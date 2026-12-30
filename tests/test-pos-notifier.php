<?php
declare(strict_types=1);
require dirname(__DIR__).'/private/src/App.php';
require dirname(__DIR__).'/private/src/PosNotifier.php';
use CafeFlore\App;
use CafeFlore\ApiError;
use CafeFlore\PosNotifier;
function ok(bool $v,string $why):void{if(!$v)throw new RuntimeException($why);}
function refused(callable $fn,int $code):void{try{$fn();throw new RuntimeException('Request accepted');}catch(ApiError $e){ok($e->status===$code,'Wrong rejection status '.$e->status);}}
// Explicitly isolated synthetic fixture; no real target identifier or credentials.
$config=['public_url'=>'https://test.flore.brdabikes.pl','pin_pepper'=>str_repeat('synthetic-fixture-',4),'database'=>['host'=>'127.0.0.1','port'=>3307,'name'=>'flore_plan_test','user'=>'root','password'=>'synthetic-ci-only']];
$bootstrap=new App($config);ok($bootstrap->one('SELECT DATABASE() AS db')['db']==='flore_plan_test','Not fixture');
$bootstrap->db->exec('CREATE DATABASE flore_pos_test CHARACTER SET utf8mb4');
$config['database']['name']='flore_pos_test';$app=new App($config);ok($app->one('SELECT DATABASE() AS db')['db']==='flore_pos_test','Not fixture');
foreach(array_filter(array_map('trim',explode(';',file_get_contents(dirname(__DIR__).'/private/schema.sql')))) as $sql)$app->db->exec($sql);
$private=sys_get_temp_dir().'/flore-pos-fixture-'.bin2hex(random_bytes(6));mkdir($private,0700);
$hash=hash('sha256','flore_pos_test');$pos=new PosNotifier($app,$private,$hash);
$owner=['id'=>'test-owner','name'=>'Fixture','role'=>'admin','active'=>1];$employee=['id'=>'test-employee','name'=>'Fixture employee','role'=>'employee','active'=>1];
$today=App::today();$clock=new DateTimeImmutable($today.' 12:00',new DateTimeZone('Europe/Warsaw'));
try {
    foreach([$owner,$employee] as $i=>$u)$app->run('INSERT INTO flore_members(id,name,role,pin_hash,active,created_at) VALUES(?,?,?,?,1,?)',[$u['id'],$u['name'],$u['role'],str_repeat((string)$i,64),App::now()]);
    $app->run("INSERT INTO flore_settings(id,cafe_name) VALUES(1,'Synthetic test')");
    $base=['title'=>'Fixture routine (must not be exposed)','time'=>'10:00','category'=>'opening','weekdays'=>127,'startsOn'=>$today];
    $r=$app->routines('POST',$base,$owner)['id'];
    $optional=$app->routines('POST',[...$base,'title'=>'Optional','checklist'=>['required'=>false]],$owner)['id'];
    $assigned=$app->routines('POST',[...$base,'title'=>'Assigned','assigneeId'=>$employee['id']],$owner)['id'];
    $future=$app->routines('POST',[...$base,'title'=>'Future','time'=>'13:00'],$owner)['id'];
    $t=$app->tasks('POST',['title'=>'Fixture one-off','day'=>$today,'time'=>'10:00','category'=>'opening'],$owner)['id'];
    $count=fn()=>(int)$app->one('SELECT COUNT(*) AS n FROM flore_tasks')['n'];
    $before=$count();ok($before===1,'Unexpected daily rows');
    refused(fn()=>($pos->manage($employee,'GET',[])),403);
    refused(fn()=>($pos->manage($employee,'POST',['action'=>'generate'])),403);
    refused(fn()=>(new PosNotifier(new App([...$config,'public_url'=>'https://flore.brdabikes.pl'],$app->db),$private,$hash))->guard(),403);
    refused(fn()=>(new PosNotifier($app,$private))->guard(),403); // actual TEST digest rejects synthetic DB
    refused(fn()=>(new PosNotifier(new App($config,$bootstrap->db),$private,$hash))->guard(),403);
    refused(fn()=>$pos->feed(str_repeat('x',64),$clock),401);
    refused(fn()=>$pos->feed(str_repeat('0',64),$clock),401);
    $status=$pos->manage($owner,'GET',[]);ok(!$status['paired']&&!$status['pairPending'],'Empty state wrong');
    $pair=$pos->manage($owner,'POST',['action'=>'generate']);$code=$pair['code'];
    ok($pair['pairPending']&&strlen(str_replace('-','',$code))===16,'Pair code wrong');
    refused(fn()=>$pos->pair(['code'=>'invalid']),400);
    $wrong=str_repeat('0',16);if(str_replace('-','',$code)===$wrong)$wrong=str_repeat('1',16);
    for($i=0;$i<10;$i++)refused(fn()=>$pos->pair(['code'=>$wrong]),401);
    refused(fn()=>$pos->pair(['code'=>$code]),401);
    $code=$pos->manage($owner,'POST',['action'=>'generate'])['code'];$token=$pos->pair(['code'=>$code])['token'];
    ok(strlen($token)===64,'Bad token');refused(fn()=>$pos->pair(['code'=>$code]),401);
    $data=file_get_contents($private.'/pos-notifier-state.json');ok(!str_contains($data,$token)&&!str_contains($data,str_replace('-','',$code)),'Raw credential persisted');
    ok((fileperms($private.'/pos-notifier-state.json')&0077)===0,'State permissions');
    $feed=$pos->feed($token,$clock);ok($feed['day']===$today&&count($feed['groups'])===1&&$feed['groups'][0]===['key'=>$today.'|opening|10:00','category'=>'opening','time'=>'10:00','count'=>2],'Shared read-only projection wrong');
    ok($count()===$before,'Feed materialized tasks');
    ok(array_keys($feed)===['day','groups','expiresAt'],'Extra data in feed');
    $_COOKIE=[];$_SERVER['HTTP_X_FLORE_DEVICE']=$token;refused(fn()=>$app->dispatch('data','GET',[]),401);refused(fn()=>$app->dispatch('export','GET',[]),401);
    $app->ensureRecurringTasks($today);$task=$app->one('SELECT * FROM flore_tasks WHERE recurrence_id=? AND day=?',[$r,$today]);
    $app->tasks('PATCH',['id'=>$task['id'],'version'=>(int)$task['version'],'action'=>'status','status'=>'done'],$owner);
    $app->tasks('DELETE',['id'=>$t,'version'=>0],$owner);
    $snapshot=$app->all('SELECT * FROM flore_tasks ORDER BY id');ok($pos->feed($token,$clock)['groups']===[],'Completed or deleted task sent');
    ok($app->all('SELECT * FROM flore_tasks ORDER BY id')===$snapshot,'Feed wrote existing tasks');
    $code2=$pos->manage($owner,'POST',['action'=>'generate'])['code'];$token2=$pos->pair(['code'=>$code2])['token'];
    refused(fn()=>$pos->feed($token,$clock),401);$pos->feed($token2,$clock);
    $pos->manage($owner,'POST',['action'=>'revoke']);refused(fn()=>$pos->feed($token2,$clock),401);
    $code3=$pos->manage($owner,'POST',['action'=>'generate'])['code'];$token3=$pos->pair(['code'=>$code3])['token'];
    file_put_contents($private.'/pos-notifier-state.json',App::json(['deviceHash'=>hash('sha256',$token3),'deviceUntil'=>time()-1]));
    refused(fn()=>$pos->feed($token3,$clock),401);
    // Rule changed since materialization: only todo takes new fields; doing retains actual fields.
    $actual=['id'=>'t','recurrence_id'=>'r','rule_id'=>'old','status'=>'todo','deleted'=>0,'time'=>'09:00','category'=>'opening','assignee_id'=>null,'checklist_meta'=>null];
    $new=['id'=>'new','routine_id'=>'r','time'=>'14:00','category'=>'day','assignee_id'=>null,'checklist_meta'=>null];
    ok(PosNotifier::groups([$actual],[$new],$today,'12:00')===[],'Stale materialization sent before new time');
    ok(PosNotifier::groups([[...$actual,'status'=>'doing']],[],$today,'12:00')[0]['time']==='09:00','In-progress task disappeared');
    ok(PosNotifier::groups([[...$actual,'deleted'=>1]],[$new],$today,'15:00')===[],'Deleted recurring occurrence resurrected');
    refused(fn()=>PosNotifier::groups([],[$new,$new],$today,'15:00'),409);
    echo "POS notifier: isolated database, authentication, rate limit, one-time pairing, revocation, expiry, minimal read-only due groups, no materialization or data writes passed.\n";
}finally{foreach(glob($private.'/*')?:[] as $p)unlink($p);rmdir($private);}
