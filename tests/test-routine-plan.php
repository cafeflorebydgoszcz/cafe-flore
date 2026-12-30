<?php
declare(strict_types=1);
require dirname(__DIR__).'/private/src/App.php';
require dirname(__DIR__).'/private/src/RoutinePlan.php';
use CafeFlore\App;
use CafeFlore\ApiError;
use CafeFlore\RoutinePlan;
function check(bool $value,string $message):void{if(!$value)throw new RuntimeException($message);}
function denied(callable $fn,int $status):void{try{$fn();throw new RuntimeException('Request unexpectedly accepted');}catch(ApiError $e){check($e->status===$status,'Unexpected error status: '.$e->status.' '.$e->getMessage());}}
$config=['public_url'=>'https://test.flore.brdabikes.pl','pin_pepper'=>str_repeat('synthetic-fixture-',4),'database'=>['host'=>'127.0.0.1','port'=>3307,'name'=>'flore_plan_test','user'=>'root','password'=>'synthetic-ci-only']];
$app=new App($config);
check($app->one('SELECT DATABASE() AS db')['db']==='flore_plan_test','Not the isolated synthetic database');
foreach(array_filter(array_map('trim',explode(';',file_get_contents(dirname(__DIR__).'/private/schema.sql')))) as $sql)$app->db->exec($sql);
check((int)$app->one('SELECT COUNT(*) AS n FROM flore_members')['n']===0,'Synthetic database is not empty');
$today=App::today();$tomorrow=App::tomorrow();
$owner=['id'=>'test-owner','name'=>'Fixture','role'=>'admin','active'=>1];
$app->run("INSERT INTO flore_members(id,name,role,pin_hash,active,created_at) VALUES(?,?,?, ?,1,?)",[$owner['id'],$owner['name'],'admin',str_repeat('0',64),App::now()]);
$app->run("INSERT INTO flore_settings(id,cafe_name) VALUES(1,'Synthetic test')");
$first=$app->routines('POST',['title'=>'Synthetic task A','description'=>'Keep original','time'=>'','category'=>'opening','weekdays'=>127,'startsOn'=>$today,'checklist'=>['required'=>true,'section'=>'Fixture','sortOrder'=>4]],$owner)['id'];
$second=$app->routines('POST',['title'=>'Synthetic task B','description'=>'Other original','time'=>'','category'=>'weekly_cleaning','weekdays'=>127,'startsOn'=>$today],$owner)['id'];
$app->ensureRecurringTasks($today);$task=$app->one('SELECT * FROM flore_tasks WHERE recurrence_id=? AND day=?',[$first,$today]);
$app->tasks('PATCH',['id'=>$task['id'],'version'=>(int)$task['version'],'action'=>'status','status'=>'done'],$owner);
$history=$app->one('SELECT * FROM flore_tasks WHERE id=?',[$task['id']]);
$plan=['format'=>'flore-routine-plan-v1','host'=>RoutinePlan::HOST,'database'=>'flore_plan_test','changes'=>[
 ['id'=>$first,'version'=>0,'set'=>['category'=>'production','time'=>'09:30','title'=>'Synthetic changed']],
 ['id'=>$second,'version'=>0,'set'=>['active'=>0]]
],'addChecks'=>true];
$count=fn()=>(int)$app->one('SELECT COUNT(*) AS n FROM flore_routines')['n'];
$preview=fn($p)=>RoutinePlan::execute($app,['action'=>'preview','plan'=>$p],$owner);
$apply=fn($p,$token)=>RoutinePlan::execute($app,['action'=>'apply','plan'=>$p,'token'=>$token],$owner);
denied(fn()=>RoutinePlan::execute($app,['action'=>'preview','plan'=>$plan],['id'=>'employee','role'=>'employee']),403);
$production=new App([...$config,'public_url'=>'https://flore.brdabikes.pl'],$app->db);
denied(fn()=>RoutinePlan::execute($production,['action'=>'preview','plan'=>$plan],$owner),403);
denied(fn()=>$preview([...$plan,'database'=>'other_db']),403);
$wrong=$plan;$wrong['changes'][1]['version']=1;
denied(fn()=>$preview($wrong),409);check($count()===2,'Version mismatch wrote records');
$bad=$plan;$bad['changes'][1]['set']=['assignee_id'=>'forbidden'];denied(fn()=>$preview($bad),400);
$good=$preview($plan);check($good['edited']===2&&$good['added']===5&&$count()===2,'Preview not read-only');
denied(fn()=>$apply($plan,str_repeat('0',64)),409);
check((int)$app->one('SELECT version FROM flore_routines WHERE id=?',[$first])['version']===0,'Bad token mutated routine');
$result=$apply($plan,$good['token']);check($result['ok']&&$count()===7,'Atomic apply failed');
check($app->one('SELECT * FROM flore_tasks WHERE id=?',[$task['id']])===$history,'Previous completion was changed');
$app->ensureRecurringTasks($tomorrow);
$row=$app->one('SELECT * FROM flore_tasks WHERE recurrence_id=? AND day=?',[$first,$tomorrow]);
check($row['category']==='production'&&$row['time']==='09:30'&&$row['assignee_id']===null,'New plan incorrect');
check($row['checklist_meta']===$history['checklist_meta'],'Checklist metadata lost');
check((int)$app->one("SELECT COUNT(*) AS n FROM flore_routines WHERE category='tidy' AND assignee_id IS NULL")['n']===5,'Five shared checks missing');
check((int)$app->one('SELECT active FROM flore_routines WHERE id=?',[$second])['active']===0,'Duplicate not paused');
denied(fn()=>$apply($plan,$good['token']),409);
$undo=$good['restorePlan'];$p=$preview($undo);$apply($undo,$p['token']);
check($count()===7,'Restore deleted records');
check($app->one('SELECT category,time,title FROM flore_routines WHERE id=?',[$first])===['category'=>'opening','time'=>'','title'=>'Synthetic task A'],'Restore did not restore fields');
check((int)$app->one('SELECT active FROM flore_routines WHERE id=?',[$second])['active']===1,'Restore did not resume');
check((int)$app->one("SELECT COUNT(*) AS n FROM flore_routines WHERE category='tidy' AND active=1")['n']===0,'Restore did not pause additions');
check($app->one('SELECT * FROM flore_tasks WHERE id=?',[$task['id']])===$history,'Restore changed history');
echo "Routine plan TEST: preview, protection, atomic application, preserved history, five shared checks and restore passed.\n";
