<?php
declare(strict_types=1);
namespace CafeFlore;

use DateTimeImmutable;
use DateTimeZone;
use Throwable;

/** Dedicated TEST-only pairing, reminder feed, optional restricted shared communications. Device credentials
 * are not member sessions and cannot authorize any other route. */
final class PosNotifier {
    public const HOST='test.flore.brdabikes.pl';
    // Pin the isolated TEST database without putting its deployment identifier in source.
    private const TEST_DB_HASH='4b90884b586d96d12d8756e68659fbc5c8d961dd2d265774d3ac5e220b9dc7ed';
    private const PAIR_TTL=600;
    private const DEVICE_TTL=7776000; // 90 days; explicit owner re-pairing, no permanent credential.
    private const MAX_ATTEMPTS=10;
    private string $path;

    public function __construct(private App $app,?string $privateDir=null,private string $testDbHash=self::TEST_DB_HASH) {
        $this->path=($privateDir??dirname(__DIR__)).'/pos-notifier-state.json';
    }
    public function guard():void {
        $db=$this->app->config['database']['name']??null;
        if(App::origin($this->app->config['public_url']??'')!=='https://'.self::HOST||
            !is_string($db)||!hash_equals($this->testDbHash,hash('sha256',$db))||
            ($this->app->one('SELECT DATABASE() AS db')['db']??null)!==$db)
            throw new ApiError(403,'Moduł działa wyłącznie w przypisanej instalacji TEST.');
    }
    private function readState():array {
        clearstatcache(true,$this->path);
        if(is_link($this->path))throw new ApiError(503,'Nieprawidłowy magazyn parowania.');
        if(!is_file($this->path))return [];
        if((fileperms($this->path)&0077)!==0||filesize($this->path)>8192)throw new ApiError(503,'Nieprawidłowy magazyn parowania.');
        $raw=file_get_contents($this->path);
        try{$value=json_decode($raw===false?'':$raw,true,8,JSON_THROW_ON_ERROR);}
        catch(Throwable){throw new ApiError(503,'Nieprawidłowy magazyn parowania.');}
        if(!is_array($value)||array_diff(array_keys($value),['pairHash','pairUntil','attempts','deviceHash','deviceUntil','pairCommunications','deviceCommunications']))throw new ApiError(503,'Nieprawidłowy magazyn parowania.');
        foreach(['deviceHash','pairHash'] as $key)if(isset($value[$key])&&(!is_string($value[$key])||!preg_match('/^[a-f0-9]{64}$/D',$value[$key])))throw new ApiError(503,'Nieprawidłowy magazyn parowania.');
        foreach(['deviceUntil','pairUntil','attempts'] as $key)if(isset($value[$key])&&(!is_int($value[$key])||$value[$key]<0))throw new ApiError(503,'Nieprawidłowy magazyn parowania.');
        foreach(['pairCommunications','deviceCommunications'] as $key)if(isset($value[$key])&&!is_bool($value[$key]))throw new ApiError(503,'Nieprawidłowy magazyn parowania.');
        return $value;
    }
    private function writeState(array $state):void {
        $tmp=tempnam(dirname($this->path),'pos-notifier-tmp-');
        if($tmp===false)throw new ApiError(503,'Nie można zapisać ustawień urządzenia.');
        try {
            $json=App::json($state);
            if(dirname($tmp)!==dirname($this->path)||!chmod($tmp,0600)||file_put_contents($tmp,$json)!==strlen($json)||!rename($tmp,$this->path))
                throw new ApiError(503,'Nie można zapisać ustawień urządzenia.');
        }finally{if(is_file($tmp))unlink($tmp);}
    }
    /** Lock is separate from atomic replacement file. No secrets in database, export, logs or public tree. */
    private function locked(callable $fn):mixed {
        $lock=$this->path.'.lock';
        if(is_link($lock))throw new ApiError(503,'Nieprawidłowy magazyn parowania.');
        $old=umask(0077);
        try{$fp=fopen($lock,'c+b');}finally{umask($old);}
        if($fp===false)throw new ApiError(503,'Nie można otworzyć magazynu parowania.');
        try {
            if(!chmod($lock,0600)||!flock($fp,LOCK_EX))throw new ApiError(503,'Nie można otworzyć magazynu parowania.');
            return $fn($this->readState());
        }finally{flock($fp,LOCK_UN);fclose($fp);}
    }
    private static function status(array $s,int $now):array {
        return ['paired'=>isset($s['deviceHash'])&&($s['deviceUntil']??0)>$now,
            'deviceExpiresAt'=>($s['deviceUntil']??0)>$now?(int)$s['deviceUntil']:null,
            'pairPending'=>isset($s['pairHash'])&&($s['pairUntil']??0)>$now&&($s['attempts']??0)<self::MAX_ATTEMPTS,
            'communicationsEnabled'=>($s['deviceUntil']??0)>$now&&($s['deviceCommunications']??false)===true,
            'pairCommunications'=>($s['pairUntil']??0)>$now&&($s['pairCommunications']??false)===true];
    }
    public function manage(array $user,string $method,array $body):array {
        App::admin($user);$this->guard();$now=time();
        return $this->locked(function(array $s)use($method,$body,$now){
            if($method==='GET')return self::status($s,$now);
            if($method!=='POST'||array_diff(array_keys($body),['action']))throw new ApiError(400,'Nieprawidłowa operacja.');
            if(($body['action']??'')==='revoke'){$this->writeState([]);return self::status([],$now);}
            if(!in_array($body['action']??'',['generate','generate-communications'],true))throw new ApiError(400,'Nieprawidłowa operacja.');
            $communications=$body['action']==='generate-communications';
            if($communications){
                require_once __DIR__.'/Announcements.php';
                if(!(new Announcements($this->app))->posReady())throw new ApiError(409,'Najpierw zaktualizuj bazę komunikatów TEST.');
            }
            $code=strtoupper(bin2hex(random_bytes(8)));
            $s['pairHash']=hash('sha256',$code);$s['pairUntil']=$now+self::PAIR_TTL;$s['attempts']=0;if($communications)$s['pairCommunications']=true;else unset($s['pairCommunications']);
            $this->writeState($s);
            return [...self::status($s,$now),'code'=>implode('-',str_split($code,4)),'pairExpiresAt'=>$s['pairUntil']];
        });
    }
    public function pair(array $body):array {
        $this->guard();
        if(array_diff(array_keys($body),['code'])||!is_string($body['code']??null)||strlen($body['code'])>32)throw new ApiError(400,'Nieprawidłowy kod.');
        $code=strtoupper(str_replace(['-',' '],'',$body['code']));
        if(!preg_match('/^[0-9A-F]{16}$/D',$code))throw new ApiError(400,'Nieprawidłowy kod.');
        return $this->locked(function(array $s)use($code){
            $now=time();
            if(!isset($s['pairHash'])||($s['pairUntil']??0)<=$now||($s['attempts']??0)>=self::MAX_ATTEMPTS)throw new ApiError(401,'Kod wygasł lub został wykorzystany. Wygeneruj nowy.');
            if(!hash_equals($s['pairHash'],hash('sha256',$code))){$s['attempts']=(int)($s['attempts']??0)+1;$this->writeState($s);throw new ApiError(401,'Kod nieprawidłowy lub wygasł.');}
            $token=bin2hex(random_bytes(32));$until=$now+self::DEVICE_TTL;
            // Single device: pairing consumes the code and invalidates previous device atomically.
            $this->writeState(['deviceHash'=>hash('sha256',$token),'deviceUntil'=>$until,...(($s['pairCommunications']??false)===true?['deviceCommunications'=>true]:[])]);
            return ['token'=>$token,'expiresAt'=>$until];
        });
    }
    public function feed(string $token,?DateTimeImmutable $now=null):array {
        return $this->withDevice($token,false,function(array $s)use($now){
            $clock=($now??new DateTimeImmutable('now'))->setTimezone(new DateTimeZone('Europe/Warsaw'));
            return ['day'=>$clock->format('Y-m-d'),'groups'=>$this->readGroups($clock),'expiresAt'=>(int)$s['deviceUntil']];
        });
    }
    private function withDevice(string $token,bool $communications,callable $fn):array {
        if(!preg_match('/^[a-f0-9]{64}$/D',$token))throw new ApiError(401,'Urządzenie nie jest sparowane.');
        $this->guard();
        return $this->locked(function(array $s)use($token,$communications,$fn){
            if(!isset($s['deviceHash'])||($s['deviceUntil']??0)<=time()||!hash_equals($s['deviceHash'],hash('sha256',$token)))throw new ApiError(401,'Urządzenie nie jest sparowane lub dostęp wygasł.');
            if($communications&&($s['deviceCommunications']??false)!==true)throw new ApiError(403,'Urządzenie nie ma dostępu do komunikatów POS.');
            return $fn($s);
        });
    }

    /** Separate opt-in capability and versioned projection; existing feed stays identical. */
    public function communications(string $token,?DateTimeImmutable $now=null):array {
        return $this->withDevice($token,true,function()use($now){
            require_once __DIR__.'/Announcements.php';
            return (new Announcements($this->app,$now?fn()=>$now:null))->posFeed();
        });
    }
    public function acknowledgeCommunication(string $token,array $body,?DateTimeImmutable $now=null):array {
        return $this->withDevice($token,true,function()use($body,$now){
            require_once __DIR__.'/Announcements.php';
            return (new Announcements($this->app,$now?fn()=>$now:null))->acknowledgePos($body);
        });
    }

    /** Read actual rows and effective rules independently of opening web app; never materialize tasks. */
    public function readGroups(DateTimeImmutable $now):array {
        $now=$now->setTimezone(new DateTimeZone('Europe/Warsaw'));
        $day=$now->format('Y-m-d');$time=$now->format('H:i');$bit=1<<(int)$now->format('w');
        return $this->app->transaction(function()use($day,$time,$bit){
            $tasks=$this->app->all('SELECT id,recurrence_id,rule_id,status,deleted,time,category,assignee_id,checklist_meta FROM flore_tasks WHERE day=?',[$day]);
            $rules=$this->app->all('SELECT id,routine_id,time,category,assignee_id,checklist_meta FROM flore_routine_rules WHERE active=1 AND valid_from<=? AND (valid_until IS NULL OR valid_until>?) AND starts_on<=? AND (ends_on IS NULL OR ends_on>=?) AND (weekdays & ?)<>0',[$day,$day,$day,$day,$bit]);
            return self::groups($tasks,$rules,$day,$time);
        });
    }
    public static function groups(array $tasks,array $rules,string $day,string $time):array {
        $byRoutine=[];$seen=[];$groups=[];
        foreach($rules as $r){$id=$r['routine_id'];if(isset($byRoutine[$id]))throw new ApiError(409,'Niezgodne reguły harmonogramu.');$byRoutine[$id]=$r;}
        $add=function(array $t)use(&$groups,$day,$time){
            if(($t['assignee_id']??null)!==null||!in_array($t['category']??'',App::CATEGORIES,true)||!preg_match('/^([01]\d|2[0-3]):[0-5]\d$/D',$t['time']??'')||$t['time']>$time)return;
            $meta=json_decode($t['checklist_meta']??'null',true);
            if(($meta['required']??true)===false)return;
            $key=$day.'|'.$t['category'].'|'.$t['time'];
            if(!isset($groups[$key]))$groups[$key]=['key'=>$key,'category'=>$t['category'],'time'=>$t['time'],'count'=>0];
            $groups[$key]['count']++;
        };
        foreach($tasks as $t){
            $id=$t['recurrence_id'];
            if($id!==null){if(isset($seen[$id]))throw new ApiError(409,'Niezgodne zadania cykliczne.');$seen[$id]=true;}
            if((int)$t['deleted']!==0||!in_array($t['status'],['todo','doing'],true))continue;
            if($id!==null&&$t['status']==='todo'){
                $r=$byRoutine[$id]??null;if(!$r)continue;
                if($r['id']!==$t['rule_id']){$add($r);continue;}
            }
            $add($t);
        }
        foreach($byRoutine as $id=>$rule)if(!isset($seen[$id]))$add($rule);
        $out=array_values($groups);usort($out,fn($a,$b)=>strcmp($a['time'],$b['time'])?:strcmp($a['category'],$b['category']));
        return $out;
    }
}
