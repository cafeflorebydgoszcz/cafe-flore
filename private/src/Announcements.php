<?php
declare(strict_types=1);
namespace CafeFlore;

use DateTimeImmutable;
use DateTimeZone;
use PDOException;

/**
 * Independent communications. No task mutations or device credentials.
 * The application must never automatically execute the additive migration.
 */
final class Announcements {
    public function __construct(private App $app, private ?\Closure $testClock=null) {}

    private function ready(): bool {
        try {
            $this->app->run('SELECT id,title,message,weekdays,starts_on,ends_on,show_from,show_until,active,version,revision,created_by,created_at,updated_at FROM flore_announcements LIMIT 0');
            $this->app->run('SELECT announcement_id,revision,occurrence_day,acknowledged_by,acknowledged_at,title_snapshot,message_snapshot FROM flore_announcement_acks LIMIT 0');
            return true;
        } catch (PDOException $e) {
            if (($e->errorInfo[0] ?? '') === '42S02') return false;
            throw $e;
        }
    }

    private function clock(): DateTimeImmutable {
        $zone=new DateTimeZone('Europe/Warsaw');
        return $this->testClock ? ($this->testClock)()->setTimezone($zone) : new DateTimeImmutable('now', $zone);
    }

    private function sunsetReady(): bool {
        try {
            $this->app->run('SELECT schedule_mode,sunset_offset,sunset_duration FROM flore_announcements LIMIT 0');
            return true;
        } catch (PDOException $e) {
            if (($e->errorInfo[0] ?? '') === '42S22') return false;
            throw $e;
        }
    }

    /** Approximate astronomical sunset for the city of Bydgoszcz, no external service. */
    public static function sunset(DateTimeImmutable $now): ?DateTimeImmutable {
        $local=$now->setTimezone(new DateTimeZone('Europe/Warsaw'));
        $info=date_sun_info($local->setTime(12,0)->getTimestamp(),53.1235,18.0084);
        $ts=$info['sunset']??null;
        if(!is_int($ts)) return null;
        $sun=$local->setTimestamp(intdiv($ts+30,60)*60);
        return $sun->format('Y-m-d')===$local->format('Y-m-d') ? $sun : null;
    }

    /** Today's actual half-open display window, independent of publication state. */
    public static function window(array $r, DateTimeImmutable $now): ?array {
        $local=$now->setTimezone(new DateTimeZone('Europe/Warsaw'));
        $day=$local->format('Y-m-d');
        if($r['starts_on']>$day || ($r['ends_on']!==null && $r['ends_on']<$day)
            || (((int)$r['weekdays'] & (1 << (int)$local->format('w')))===0)) return null;
        $mode=$r['schedule_mode']??'fixed';
        if($mode==='fixed') return ['from'=>$r['show_from'],'until'=>$r['show_until']];
        if($mode!=='sunset' || !isset($r['sunset_offset'],$r['sunset_duration'])) return null;
        $offset=(int)$r['sunset_offset']; $duration=(int)$r['sunset_duration'];
        if($offset < -180 || $offset > 180 || $duration < 5 || $duration > 120) return null;
        $sun=self::sunset($local);
        if($sun===null) return null;
        $start=$sun->setTimestamp($sun->getTimestamp()+60*$offset);
        $end=$start->setTimestamp($start->getTimestamp()+60*$duration);
        $from=$start->format('H:i');
        // Outside configured hours: do not advance or postpone the reminder.
        if($start->format('Y-m-d')!==$day || $from<$r['show_from'] || $from>=$r['show_until'])return null;
        $until=$end->format('Y-m-d')===$day ? min($end->format('H:i'),$r['show_until']) : $r['show_until'];
        return ['from'=>$from,'until'=>$until];
    }

    public static function occurrence(array $r, DateTimeImmutable $now): bool {
        if((int)$r['active']!==1)return false;
        $window=self::window($r,$now);
        $time=$now->setTimezone(new DateTimeZone('Europe/Warsaw'))->format('H:i');
        return $window!==null && $window['from']<=$time && $time<$window['until'];
    }

    private static function fields(array $d,bool $sunsetReady): array {
        $from=App::text($d['show_from']??null,'godzina wyświetlenia',5);
        $until=App::text($d['show_until']??null,'godzina wygaśnięcia',5);
        foreach ([$from,$until] as $time) if (!preg_match('/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/D',$time)) throw new ApiError(400,'Wybierz prawidłowe godziny.');
        if ($until <= $from) throw new ApiError(400,'Godzina wygaśnięcia musi być późniejsza tego samego dnia.');
        $start=App::date($d['starts_on']??null);
        $end=($d['ends_on']??null)===null || $d['ends_on']==='' ? null : App::date($d['ends_on']);
        if ($end!==null && $end<$start) throw new ApiError(400,'Data zakończenia nie może poprzedzać rozpoczęcia.');
        $days=$d['weekdays']??null;
        if(!is_int($days)||$days<1||$days>127) throw new ApiError(400,'Wybierz co najmniej jeden dzień tygodnia.');
        $active=$d['active']??null;
        if(!is_bool($active)) throw new ApiError(400,'Wybierz stan publikacji.');
        $mode=$d['schedule_mode']??'fixed';
        if(!in_array($mode,['fixed','sunset'],true))throw new ApiError(400,'Nieprawidłowy rodzaj harmonogramu.');
        if($mode==='sunset'&&!$sunsetReady)throw new ApiError(409,'Opcja zachodu słońca wymaga aktualizacji bazy.');
        $offset=null;$duration=null;
        if($mode==='sunset'){
            $offset=$d['sunset_offset']??null;$duration=$d['sunset_duration']??null;
            if(!is_int($offset)||$offset < -180||$offset > 180)throw new ApiError(400,'Przesunięcie musi wynosić od -180 do 180 minut.');
            if(!is_int($duration)||$duration < 5||$duration > 120)throw new ApiError(400,'Ważność komunikatu: od 5 do 120 minut.');
        }
        return [
            'title'=>App::text($d['title']??null,'tytuł',120),
            'message'=>App::text($d['message']??null,'treść',1000),
            'weekdays'=>$days, 'starts_on'=>$start, 'ends_on'=>$end,
            'show_from'=>$from,'show_until'=>$until,'active'=>$active?1:0,
            ...($sunsetReady?['schedule_mode'=>$mode,'sunset_offset'=>$offset,'sunset_duration'=>$duration]:[]),
        ];
    }

    private static function id(mixed $v): string {
        if (!is_string($v) || !preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/D',$v)) throw new ApiError(400,'Nieprawidłowy identyfikator komunikatu.');
        return $v;
    }

    private function read(array $u): array {
        $now=$this->clock();$today=$now->format('Y-m-d');
        if (!$this->ready()) return ['ready'=>false,'today'=>$today,'items'=>[],'acks'=>[]];
        $sunsetReady=$this->sunsetReady();
        if ($u['role']==='admin') {
            $items=$this->app->all('SELECT * FROM flore_announcements ORDER BY active DESC,updated_at DESC,id');
            $acks=$this->app->all('SELECT a.announcement_id,a.revision,a.occurrence_day,a.acknowledged_at,a.title_snapshot,a.message_snapshot,m.name AS acknowledged_name FROM flore_announcement_acks a LEFT JOIN flore_members m ON a.acknowledged_by=m.id ORDER BY a.acknowledged_at DESC LIMIT 100');
            foreach($items as &$item)if(($item['schedule_mode']??'fixed')==='sunset')$item['today_window']=self::window($item,$now);
            unset($item);
            return ['ready'=>true,'today'=>$today,'items'=>$items,'acks'=>$acks,'sunsetReady'=>$sunsetReady,'sunsetToday'=>$sunsetReady?self::sunset($now)?->format('H:i'):null];
        }
        $items=$this->app->all('SELECT n.*
            FROM flore_announcements n LEFT JOIN flore_announcement_acks a ON a.announcement_id=n.id AND a.revision=n.revision AND a.occurrence_day=?
            WHERE n.active=1 AND n.starts_on<=? AND (n.ends_on IS NULL OR n.ends_on>=?) AND a.announcement_id IS NULL ORDER BY n.show_from,n.id',[$today,$today,$today]);
        $due=[];
        foreach($items as $r) if(self::occurrence($r,$now)) {
            $window=self::window($r,$now);
            $due[]=['id'=>$r['id'],'title'=>$r['title'],'message'=>$r['message'],'revision'=>(int)$r['revision'],'occurrence_day'=>$today,'show_until'=>$window['until'],'show_from'=>$window['from']];
        }
        usort($due,fn($a,$b)=>[$a['show_from'],$a['id']]<=>[$b['show_from'],$b['id']]);
        return ['ready'=>true,'today'=>$today,'items'=>$due];
    }

    public function manage(string $method,array $d,array $u): array {
        if($method==='GET') return $this->read($u);
        App::admin($u);
        if(!$this->ready()) throw new ApiError(409,'Moduł komunikatów nie został jeszcze uruchomiony.');
        $sunsetReady=$this->sunsetReady();
        if($method==='POST') {
            $f=self::fields($d,$sunsetReady);$id=App::uuid();$now=App::now();
            // Column names come exclusively from the validated field allowlist above.
            $columns=implode(',',array_keys($f));$marks=implode(',',array_fill(0,count($f)+4,'?'));
            $this->app->run("INSERT INTO flore_announcements(id,$columns,created_by,created_at,updated_at) VALUES($marks)",[$id,...array_values($f),$u['id'],$now,$now]);
            return ['id'=>$id,'ok'=>true];
        }
        $id=self::id($d['id']??null);
        $version=$d['version']??null;
        if(!is_int($version)||$version<1)throw new ApiError(400,'Odśwież wersję komunikatu.');
        return $this->app->transaction(function()use($id,$version,$d,$sunsetReady) {
            $old=$this->app->one('SELECT * FROM flore_announcements WHERE id=? FOR UPDATE',[$id]);
            if(!$old)throw new ApiError(404,'Nie znaleziono komunikatu.');
            if((int)$old['version']!==$version)throw new ApiError(409,'Komunikat został zmieniony. Odśwież i spróbuj ponownie.');
            if(($d['action']??'')==='toggle') {
                $active=$d['active']??null;
                if(!is_bool($active))throw new ApiError(400,'Wybierz stan publikacji.');
                $this->app->run('UPDATE flore_announcements SET active=?,version=version+1,updated_at=? WHERE id=?',[$active?1:0,App::now(),$id]);
            } else {
                if(($old['schedule_mode']??'fixed')==='sunset' && !array_key_exists('schedule_mode',$d))throw new ApiError(409,'Odśwież aplikację przed edycją harmonogramu zachodu.');
                $f=self::fields($d,$sunsetReady);$changed=false;
                foreach($f as $k=>$v) if($k!=='active' && ($v===null ? $old[$k]!==null : (string)$old[$k] !== (string)$v)) $changed=true;
                $set=implode(',',array_map(fn($k)=>$k.'=?',array_keys($f)));
                $this->app->run("UPDATE flore_announcements SET $set,version=version+1,revision=revision+?,updated_at=? WHERE id=?",[...array_values($f),$changed?1:0,App::now(),$id]);
            }
            return ['ok'=>true];
        });
    }

    public function acknowledge(array $d,array $u): array {
        if($u['role']!=='employee')throw new ApiError(403,'Potwierdzenie wymaga zalogowania na konto pracownika.');
        if(!$this->ready())throw new ApiError(409,'Moduł komunikatów nie został jeszcze uruchomiony.');
        $id=self::id($d['id']??null);$revision=$d['revision']??null;$date=App::date($d['occurrence_day']??null);
        if(!is_int($revision)||$revision<1)throw new ApiError(400,'Nieprawidłowa wersja komunikatu.');
        return $this->app->transaction(function()use($id,$revision,$date,$u) {
            // Lock the definition: an edit, pause or competing confirmation cannot race publication.
            $r=$this->app->one('SELECT * FROM flore_announcements WHERE id=? FOR UPDATE',[$id]);
            if(!$r || (int)$r['revision']!==$revision)throw new ApiError(409,'Komunikat uległ zmianie. Odśwież ekran.');
            $now=$this->clock();
            if($now->format('Y-m-d')!==$date)throw new ApiError(409,'Komunikat dotyczy innego dnia.');
            $exists=$this->app->one('SELECT announcement_id FROM flore_announcement_acks WHERE announcement_id=? AND revision=? AND occurrence_day=?',[$id,$revision,$date]);
            if($exists)return ['ok'=>true,'alreadyAcknowledged'=>true];
            if(!self::occurrence($r,$now))throw new ApiError(409,'Ten komunikat nie jest już dostępny.');
            $this->app->run('INSERT INTO flore_announcement_acks(announcement_id,revision,occurrence_day,acknowledged_by,acknowledged_at,title_snapshot,message_snapshot) VALUES(?,?,?,?,?,?,?)',[$id,$revision,$date,$u['id'],App::now(),$r['title'],$r['message']]);
            return ['ok'=>true,'alreadyAcknowledged'=>false];
        });
    }
}
