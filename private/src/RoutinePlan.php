<?php
declare(strict_types=1);
namespace CafeFlore;

/** Explicitly previewed, atomic schedule edits on the isolated TEST installation.
 * No deletes, no account changes, no direct edits of daily tasks or past rules.
 */
final class RoutinePlan {
    public const HOST='test.flore.brdabikes.pl';
    private const FIELDS=['title','description','time','category','weekdays','active'];

    public static function guard(App $app,array $plan,array $user):void {
        App::admin($user);
        if(App::origin($app->config['public_url']??'')!=='https://'.self::HOST ||
            ($plan['host']??null)!==self::HOST ||
            !is_string($plan['database']??null) || $plan['database']==='' ||
            $plan['database']!==($app->config['database']['name']??null) ||
            $plan['database']!==($app->one('SELECT DATABASE() AS db')['db']??null))
            throw new ApiError(403,'Ten plan można zastosować wyłącznie w przypisanej bazie testowej Café Flore.');
        if(($plan['format']??null)!=='flore-routine-plan-v1')throw new ApiError(400,'Nieobsługiwany format planu.');
    }

    private static function fields(array $row):array {
        $copy=array_intersect_key($row,array_flip(self::FIELDS));
        return [...$copy,'weekdays'=>(int)$row['weekdays'],'active'=>(int)$row['active']];
    }

    public static function change(array $old,array $change):array {
        if(array_diff(array_keys($change),['id','version','set']))throw new ApiError(400,'Nieobsługiwane pola planu.');
        App::version($change,$old,'Cykl');
        $set=$change['set']??null;
        if(!is_array($set)||!$set||array_is_list($set)||array_diff(array_keys($set),self::FIELDS))
            throw new ApiError(400,'Plan zawiera nieobsługiwane zmiany.');
        $f=array_replace(self::fields($old),$set);
        $f['title']=App::text($f['title'],'nazwa zadania');
        if(!is_string($f['description'])||mb_strlen($f['description'],'UTF-8')>1500)throw new ApiError(400,'Nieprawidłowy opis cyklu.');
        $f['time']=App::text($f['time'],'godzina',5,false);
        if($f['time']!==''&&!preg_match('/^([01]\d|2[0-3]):[0-5]\d$/D',$f['time']))throw new ApiError(400,'Nieprawidłowa godzina cyklu.');
        if(!in_array($f['category'],App::CATEGORIES,true)||($f['category']==='tidy'&&$f['time']===''))throw new ApiError(400,'Nieprawidłowa kategoria lub godzina kontroli porządku.');
        if($f['category']==='production'&&!empty(json_decode($old['checklist_meta']??'null',true)['requiresValue']))throw new ApiError(400,'Pomiar temperatur nie może stać się kontrolą produkcji.');
        if(!is_int($f['weekdays'])||$f['weekdays']<1||$f['weekdays']>127||!in_array($f['active'],[0,1],true))throw new ApiError(400,'Nieprawidłowy harmonogram cyklu.');
        return $f;
    }

    public static function execute(App $app,array $d,array $user):array {
        $plan=$d['plan']??null;
        if(!is_array($plan))throw new ApiError(400,'Wybierz plik planu.');
        self::guard($app,$plan,$user);
        if(array_diff(array_keys($plan),['format','host','database','changes','addChecks'])||
            !in_array($d['action']??null,['preview','apply'],true)||
            !is_bool($plan['addChecks']??false)||
            !is_array($plan['changes']??null)||!array_is_list($plan['changes'])||count($plan['changes'])>150)
            throw new ApiError(400,'Nieprawidłowy plan cykli.');
        return $app->transaction(function()use($app,$plan,$d,$user){
            // Lock in stable order. Preview and commit use the same validation, with optimistic versions.
            $rows=$app->all('SELECT * FROM flore_routines ORDER BY id FOR UPDATE');
            $byId=array_column($rows,null,'id');$seen=[];$edits=[];$reverse=[];$preview=[];$new=[];$skipped=[];
            $effective=App::tomorrow();
            foreach($plan['changes'] as $entry){
                if(!is_array($entry))throw new ApiError(400,'Nieprawidłowa zmiana.');
                $id=App::text($entry['id']??null,'cykl',80);
                if(isset($seen[$id])||!isset($byId[$id]))throw new ApiError(409,'Brak cyklu lub powtórzony identyfikator. Nie zapisano żadnych zmian.');
                $seen[$id]=true;$old=$byId[$id];$f=self::change($old,$entry);$before=self::fields($old);
                if($before==$f)continue;
                $current=$app->all('SELECT id,valid_from FROM flore_routine_rules WHERE routine_id=? AND valid_until IS NULL FOR UPDATE',[$id]);
                if(count($current)!==1||$current[0]['valid_from']>$effective)throw new ApiError(409,'Niezgodny stan reguł cyklu. Nie zapisano zmian.');
                $edits[]=['old'=>$old,'new'=>$f];
                $reverse[]=['id'=>$id,'version'=>(int)$old['version']+1,'set'=>$before];
                $preview[]=['id'=>$id,'before'=>$before,'after'=>$f];
            }
            if($plan['addChecks']??false){
                foreach(['11:00','13:00','15:00','17:00','19:00'] as $i=>$time){
                    $source='flore-tidy-v1-'.str_replace(':','',$time);
                    $id='imp_'.substr(hash('sha256','cafe-flore:'.$source),0,32);
                    $exists=false;
                    foreach($rows as $row){
                        $f=$row;
                        foreach($edits as $edit)if($edit['old']['id']===$row['id']){$f=array_replace($row,$edit['new']);break;}
                        $meta=json_decode($row['checklist_meta']??'null',true);
                        if($row['id']===$id||($meta['sourceId']??'')===$source||($f['category']==='tidy'&&$f['time']===$time)){$exists=true;break;}
                    }
                    if($exists){$skipped[]=$time;continue;}
                    $fields=['title'=>'Kontrola porządku · '.$time,'description'=>'Sprawdź salę i stoliki, WC (czystość i wyposażenie), bar i stanowiska oraz widoczne zabrudzenia. Usuń drobne braki, które można szybko uzupełnić. Gdy problemu nie można rozwiązać, zgłoś go zamiast odhaczać kontrolę.','category'=>'tidy','time'=>$time,'priority'=>'normal','assigneeId'=>'','weekdays'=>127,'startsOn'=>$effective,'endsOn'=>'','checklist'=>['required'=>true,'section'=>'Obchody','sortOrder'=>$i+1,'sourceId'=>$source,'requiresValue'=>false,'requiresNoteOnFail'=>true]];
                    $new[]=['id'=>$id,'fields'=>$fields];
                    $reverse[]=['id'=>$id,'version'=>0,'set'=>['active'=>0]];
                    $preview[]=['id'=>$id,'before'=>null,'after'=>['title'=>$fields['title'],'description'=>$fields['description'],'category'=>'tidy','time'=>$time,'weekdays'=>127,'active'=>1]];
                }
            }
            if(!$preview)throw new ApiError(409,'Brak nowych zmian do zastosowania. Plan mógł już zostać zapisany.');
            // Token binds the preview, full locked schedule and actor to the effective date.
            $token=hash_hmac('sha256',App::json([$plan,$rows,$preview,$effective,$user['id']]),$app->config['pin_pepper']);
            $restore=['format'=>'flore-routine-plan-v1','host'=>self::HOST,'database'=>$plan['database'],'changes'=>$reverse,'addChecks'=>false];
            if($d['action']==='preview')return ['token'=>$token,'effectiveFrom'=>$effective,'changes'=>$preview,'restorePlan'=>$restore,'skippedChecks'=>$skipped,'edited'=>count($edits),'added'=>count($new)];
            if(!is_string($d['token']??null)||!hash_equals($token,$d['token']))throw new ApiError(409,'Plan lub cykle zmieniły się po podglądzie. Wczytaj plik ponownie.');
            foreach($edits as $edit){
                $old=$edit['old'];$f=array_replace($old,$edit['new']);$id=$old['id'];
                $app->run('UPDATE flore_routines SET title=?,description=?,time=?,category=?,weekdays=?,active=?,updated_at=?,version=version+1 WHERE id=?',[$f['title'],$f['description'],$f['time'],$f['category'],$f['weekdays'],$f['active'],App::now(),$id]);
                $app->run('UPDATE flore_routine_rules SET valid_until=? WHERE routine_id=? AND valid_until IS NULL',[$effective,$id]);
                $app->insertRule($f,$effective,$user['id']);
                $app->event($user['id'],$f['active']!==(int)$old['active']?($f['active']?'routine_resumed':'routine_paused'):'routine_updated',$f['title'],null,'Plan cykli TEST od '.$effective);
            }
            // Existing create path preserves the stable source ID and starts tomorrow.
            foreach($new as $item){
                $r=$app->routines('POST',$item['fields'],$user);
                if(empty($r['created'])||$r['id']!==$item['id'])throw new ApiError(409,'Cykl kontroli porządku już istnieje. Nie zapisano zmian.');
            }
            return ['ok'=>true,'effectiveFrom'=>$effective,'edited'=>count($edits),'added'=>count($new)];
        });
    }
}
