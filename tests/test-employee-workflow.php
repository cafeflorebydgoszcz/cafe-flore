<?php
declare(strict_types=1);
require dirname(__DIR__).'/private/src/App.php';
use CafeFlore\App;
use CafeFlore\ApiError;
function ok(bool $v,string $why):void{if(!$v)throw new RuntimeException($why);}
function denied(callable $fn,int $code):void{try{$fn();throw new RuntimeException('Request accepted');}catch(ApiError $e){ok($e->status===$code,'Wrong rejection status '.$e->status);}}
$config=['public_url'=>'https://test.flore.brdabikes.pl','pin_pepper'=>str_repeat('synthetic-fixture-',4),'database'=>['host'=>'127.0.0.1','port'=>3307,'name'=>'flore_plan_test','user'=>'root','password'=>'synthetic-ci-only']];
$bootstrap=new App($config);
ok($bootstrap->one('SELECT DATABASE() AS db')['db']==='flore_plan_test','Not fixture');
$bootstrap->db->exec('CREATE DATABASE flore_employee_test CHARACTER SET utf8mb4');
$config['database']['name']='flore_employee_test';
$app=new App($config);
ok($app->one('SELECT DATABASE() AS db')['db']==='flore_employee_test','Not fixture');
foreach(array_filter(array_map('trim',explode(';',file_get_contents(dirname(__DIR__).'/private/schema.sql')))) as $sql)$app->db->exec($sql);
$actorIds=['owner','employee_a','employee_b'];
$tokens=[];
foreach($actorIds as $i=>$id){
    $app->run('INSERT INTO flore_members(id,name,role,pin_hash,active,created_at) VALUES(?,?,?,?,1,?)',[$id,'Fixture '.$id,$i===0?'admin':'employee',str_repeat((string)$i,64),App::now()]);
    $tokens[$id]=bin2hex(random_bytes(32));
    $app->run('INSERT INTO flore_sessions(token_hash,member_id,expires_at) VALUES(?,?,?)',[hash('sha256',$tokens[$id]),$id,App::millis()+600000]);
}
$app->run("INSERT INTO flore_settings(id,cafe_name) VALUES(1,'Synthetic test')");
$_GET=['day'=>App::today()];$day=$_GET['day'];
$as=function(string $id)use($tokens){$_COOKIE=['flore_session'=>$tokens[$id]];};
$call=fn($route,$method='GET',$body=[])=>$app->dispatch($route,$method,$body);
$create=fn($fields)=>$call('tasks','POST',[...['title'=>'Synthetic task','day'=>$day,'category'=>'day','time'=>'09:00'],...$fields])['id'];
$status=fn($id,$version,$state,$note='')=>$call('tasks','PATCH',['id'=>$id,'version'=>$version,'action'=>'status','status'=>$state,'note'=>$note]);
$index=fn($data)=>array_column($data['tasks'],null,'id');
$_COOKIE=[];denied(fn()=>$call('data'),401);
$as('owner');
$shared=$create(['title'=>'Shared task']);
$problem=$create(['title'=>'Shared issue']);
$assignedA=$create(['title'=>'Assigned A','assigneeId'=>'employee_a']);
$assignedB=$create(['title'=>'Assigned B','assigneeId'=>'employee_b']);
$as('employee_a');$data=$call('data');$rows=$index($data);
ok(count($rows)===3&&isset($rows[$shared],$rows[$problem],$rows[$assignedA])&&!isset($rows[$assignedB]),'Incorrect employee A visibility');
ok($data['events']===[]&&$data['routines']===[]&&!isset($data['serverNow']),'Owner data exposed to employee');
ok(!isset($data['members'][0]['pin_hash']),'PIN hash exposed');
denied(fn()=>$status($assignedB,0,'done'),403);
denied(fn()=>$create([]),403);
denied(fn()=>$call('tasks','DELETE',['id'=>$shared,'version'=>0]),403);
denied(fn()=>$call('members','POST',[]),403);
denied(fn()=>$call('routines','POST',[]),403);
denied(fn()=>$call('export'),403);
denied(fn()=>$status($problem,0,'issue'),400);
$status($shared,0,'done');$status($problem,0,'issue','Synthetic problem');
$as('employee_b');$data=$call('data');$rows=$index($data);
ok(count($rows)===3&&isset($rows[$shared],$rows[$problem],$rows[$assignedB])&&!isset($rows[$assignedA]),'Incorrect employee B visibility');
ok($rows[$shared]['status']==='done'&&$rows[$shared]['completed_by']==='employee_a','Shared completion visible or attribution failed');
denied(fn()=>$status($shared,1,'todo'),403);
$as('owner');$data=$call('data');$rows=$index($data);
ok(count($rows)===4&&isset($data['serverNow'])&&strtotime($data['serverNow'])!==false,'Owner selected-day snapshot incomplete');
ok($rows[$problem]['status']==='issue'&&$rows[$problem]['note']==='Synthetic problem'&&$rows[$problem]['completed_by']==='employee_a','Problem missing in owner snapshot');
ok(count(array_filter($data['events'],fn($e)=>$e['action']==='completed'&&$e['task_id']===$shared&&$e['actor_id']==='employee_a'))===1,'Completion audit incorrect');
ok(count(array_filter($data['events'],fn($e)=>$e['action']==='problem_reported'&&$e['task_id']===$problem&&$e['actor_id']==='employee_a'))===1,'Problem audit incorrect');
$status($problem,1,'done');$status($shared,1,'todo');
ok($index($call('data'))[$problem]['status']==='done'&&$index($call('data'))[$shared]['status']==='todo','Owner resolution failed');
echo "Employee workflow: isolated MySQL, authenticated role separation, shared state, completion attribution, issue visibility and resolution, forbidden operations passed.\n";

require __DIR__."/test-announcements.php";
