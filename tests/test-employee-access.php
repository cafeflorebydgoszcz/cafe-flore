<?php
declare(strict_types=1);
require dirname(__DIR__).'/private/src/App.php';
use CafeFlore\App;

final class RecordingPDO extends PDO {
    public array $queries=[];
    public function __construct() {}
    public function inTransaction(): bool { return true; }
    public function prepare(string $query, array $options=[]): PDOStatement|false {
        return new RecordingStatement($this,$query);
    }
}
final class RecordingStatement extends PDOStatement {
    public function __construct(private RecordingPDO $db,private string $sql) {}
    public function execute(?array $params=null):bool {
        $this->db->queries[]=[$this->sql,$params];
        return true;
    }
    public function fetchAll(int $mode=PDO::FETCH_DEFAULT,mixed ...$args):array {
        if(str_contains($this->sql,'FROM flore_events e'))return [['id'=>'test_event']];
        if(str_contains($this->sql,'FROM flore_routines r'))return [['id'=>'test_routine']];
        return [];
    }
    public function fetch(int $mode=PDO::FETCH_DEFAULT,int $cursorOrientation=PDO::FETCH_ORI_NEXT,int $cursorOffset=0):mixed {
        return ['cafe_name'=>'Test'];
    }
}
function check(bool $condition,string $message):void {
    if(!$condition)throw new RuntimeException($message);
}
$db=new RecordingPDO();
$app=new App([],$db);
$employee=$app->data(['id'=>'test_employee','role'=>'employee'],'2026-12-30');
check($employee['events']===[],'Employee received history');
check($employee['routines']===[],'Employee received routines');
check(!array_filter($db->queries,fn($q)=>str_contains($q[0],'FROM flore_events e')),'Employee fetched events');
$taskQuery=array_values(array_filter($db->queries,fn($q)=>str_contains($q[0],'FROM flore_tasks t LEFT JOIN')));
check(count($taskQuery)===1&&str_contains($taskQuery[0][0],'(t.assignee_id=? OR t.assignee_id IS NULL)')&&$taskQuery[0][1]===['2026-12-30','test_employee'],'Employee task visibility changed');
$db->queries=[];
$owner=$app->data(['id'=>'owner','role'=>'admin'],'2026-12-30');
check($owner['events']===[['id'=>'test_event']],'Owner history missing');
check($owner['routines']===[['id'=>'test_routine']],'Owner routine list missing');
echo "Employee access: all tests passed.\n";


// Production uses the existing completion note and status; validate the two explicit outcomes.
foreach(['Sprawdzono — zapas wystarcza','Przygotowano / uzupełniono'] as $outcome)App::requireProductionOutcome('production','done',$outcome);
try{App::requireProductionOutcome('production','done','');throw new RuntimeException('Production accepted without outcome');}catch(CafeFlore\ApiError $e){check($e->status===400,'Missing stock outcome was not rejected');}
App::requireProductionOutcome('production','issue','Brakuje składnika');
App::requireProductionOutcome('opening','done','');
foreach(['production','tidy'] as $category){$fields=App::taskFields(['title'=>'Test','category'=>$category,'time'=>'13:00']);check($fields['category']===$category,'New category rejected');}
echo "Production outcomes and categories: passed.\n";

$tidy=['category'=>'tidy','day'=>'2026-12-30','time'=>'13:00'];
try{App::requireTidyWindow($tidy,'done',new DateTimeImmutable('2026-12-30T11:49:00Z'));throw new RuntimeException('Early TIDY permitted');}catch(CafeFlore\ApiError $e){check($e->status===400,'Early TIDY not blocked');}
App::requireTidyWindow($tidy,'done',new DateTimeImmutable('2026-12-30T11:50:00Z'));
App::requireTidyWindow($tidy,'issue',new DateTimeImmutable('2026-12-30T11:00:00Z'));
echo "TIDY confirmation window: passed.\n";
