import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
let vite, journey, storage, Page, foundations, isoModule, trainingContext
before(async () => {
  vite = await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'})
  journey = await vite.ssrLoadModule('/src/calisthenicsJourney.ts')
  foundations = await vite.ssrLoadModule('/src/skillFoundations.ts')
  isoModule = await vite.ssrLoadModule('/src/isotefleData.ts')
  trainingContext = await vite.ssrLoadModule('/src/skillTrainingContext.ts')
  storage = await vite.ssrLoadModule('/src/workoutStorage.ts')
  Page = (await vite.ssrLoadModule('/src/CalisthenicsJourneyPage.tsx')).CalisthenicsJourney
})
after(async () => { await vite?.close() })
const pull = {skillId:'pull-up',value:12,recordedAt:1700000000000,notes:'Previously recorded'}
test('six independent skill paths are informational and baseline records start empty', () => {
  assert.equal(journey.skillPaths.length,6)
  assert.equal(new Set(journey.skillMovements.map(x=>x.id)).size,journey.skillMovements.length)
  assert.deepEqual(storage.createInitialData().skillBaselines,[])
  const html=renderToStaticMarkup(createElement(Page,{records:[],canSave:true,onSave:async()=>true,onBack:()=>{},onOpenIso:()=>{}}))
  assert.match(html,/No new maximum-effort tests/)
  assert.match(html,/No deadlines/)
  assert.match(html,/Not recorded/)
  assert.match(html,/View IsoTeFle/)
})
test('baseline values retain their units and reject invalid numbers, duplicates and unknown movements', () => {
  const weighted={...pull,skillId:'weighted-pull-up',weightKg:10,sets:3,value:8}
  const timed={...pull,skillId:'l-sit',value:10.5}
  assert.equal(journey.describeSkillBaseline(weighted),'+10 kg · 8 reps · 3 sets')
  assert.equal(journey.describeSkillBaseline(timed),'10.5 sec')
  assert.equal(journey.isSkillBaselines([pull,weighted,timed]),true)
  for(const bad of [{...pull,value:0},{...pull,value:Infinity},{...pull,value:1.5},{...pull,weightKg:2},{...weighted,sets:0},{...weighted,weightKg:undefined},{...pull,skillId:'unknown'},{...pull,notes:'x'.repeat(501)}]) assert.equal(journey.isSkillBaseline(bad),false)
  assert.equal(journey.isSkillBaselines([pull,pull]),false)
})
test('updating a self-reported baseline does not fabricate history or alter training data', () => {
  const before=storage.createInitialData()
  const updated=journey.upsertSkillBaseline([pull],{...pull,value:13})
  assert.equal(updated.length,1);assert.equal(updated[0].value,13)
  const snapshot={...before,skillBaselines:updated}
  assert.equal(storage.isAppData(snapshot),true)
  assert.deepEqual(storage.normalizeAppData(snapshot).skillBaselines,updated)
  assert.deepEqual(snapshot.history,before.history)
  assert.equal(snapshot.currentWorkout,before.currentWorkout)
  const {skillBaselines:_unused,...old}=before
  assert.deepEqual(storage.normalizeAppData(old).skillBaselines,[])
  assert.equal(storage.isAppData({...before,skillBaselines:[pull,pull]}),false)
})


test('practice records are independent, validated and append only by unique identity', () => {
  const record={...pull,id:'practice-1',quality:'Controlled'}
  const next=journey.appendSkillPractice([],record)
  const twice=journey.appendSkillPractice(next,{...record,id:'practice-2',value:8})
  assert.equal(next.length,1)
  assert.equal(twice.length,2)
  assert.throws(()=>journey.appendSkillPractice(next,record),/duplicate/)
  for(const bad of [{...record,id:''},{...record,id:' bad '},{...record,quality:'ready'},{...record,value:0},{...record,skillId:'unknown'}]) assert.equal(journey.isSkillPractice(bad),false)
  assert.equal(journey.isSkillPractices([record,record]),false)
  const before=storage.createInitialData()
  const data={...before,skillPractices:twice}
  assert.equal(storage.isAppData(data),true)
  assert.deepEqual(storage.normalizeAppData(data).skillPractices,twice)
  assert.deepEqual(data.skillBaselines,[])
  assert.deepEqual(data.history,before.history)
  assert.equal(storage.isAppData({...data,skillPractices:[record,record]}),false)
  const old={...before};delete old.skillPractices
  assert.deepEqual(storage.normalizeAppData(old).skillPractices,[])
})

test('practice journal renders actual results and neutral history, not prescribed targets', () => {
  const html=renderToStaticMarkup(createElement(Page,{records:[],practices:[{...pull,id:'practice-1',quality:'Controlled',notes:'Synthetic note'}],canSave:true,onSave:async()=>true,onSavePractice:async()=>true,onBack:()=>{},onOpenIso:()=>{}}))
  assert.match(html,/Record a practice result/)
  assert.match(html,/Practice history/i)
  assert.match(html,/Synthetic note/)
  assert.match(html,/12 reps/)
  assert.match(html,/not an additional workout/)
  assert.match(html,/Results do not indicate readiness/)
})

test('partial practice drafts retain entered fields, reject malformed data and normalize older backups', () => {
  const draft={id:'draft-1',skillId:'weighted-pull-up',value:'8',weight:'10',sets:'',notes:'Incomplete entry',quality:'Controlled'}
  const before=storage.createInitialData()
  assert.equal(journey.isSkillPracticeDraft(draft),true)
  for(const bad of [{...draft,value:'0'},{...draft,value:'1.5'},{...draft,weight:'Infinity'},{...draft,sets:'2.5'},{...draft,skillId:'pull-up'},{...draft,quality:'ready'},{...draft,notes:'x'.repeat(501)}]) assert.equal(journey.isSkillPracticeDraft(bad),false)
  const saved=storage.changeSkillPracticeDraft(before,null,draft)
  assert.equal(storage.isAppData(saved),true)
  assert.deepEqual(storage.normalizeAppData(saved).skillPracticeDraft,draft)
  assert.deepEqual(saved.skillPractices,[])
  assert.deepEqual(saved.history,before.history)
  const old={...before};delete old.skillPracticeDraft
  assert.equal(storage.normalizeAppData(old).skillPracticeDraft,null)
  assert.equal(storage.isAppData({...saved,skillPracticeDraft:{...draft,sets:2}}),false)
})

test('draft finishing is atomic, identity-bound and cannot append the same observation twice', () => {
  const draft={id:'draft-1',skillId:'pull-up',value:'8',weight:'',sets:'',notes:'',quality:'Controlled'}
  const record={...pull,id:draft.id,value:8,quality:'Controlled'}
  const initial=storage.createInitialData()
  const saved=storage.changeSkillPracticeDraft(initial,null,draft)
  const edited=storage.changeSkillPracticeDraft(saved,draft,{...draft,value:'7'})
  assert.throws(()=>storage.finishSkillPractice(edited,draft,record),/changed/)
  assert.throws(()=>storage.finishSkillPractice(saved,draft,{...record,id:'another'}),/identity/)
  const done=storage.finishSkillPractice(saved,draft,record)
  assert.deepEqual(done.skillPractices,[record]);assert.equal(done.skillPracticeDraft,null)
  assert.throws(()=>storage.finishSkillPractice(done,draft,record),/changed/)
  assert.throws(()=>storage.finishSkillPractice(done,null,record),/duplicate/)
  assert.throws(()=>storage.changeSkillPracticeDraft(done,null,draft),/Invalid/)
  assert.equal(storage.isAppData({...done,skillPracticeDraft:draft}),false)
  assert.deepEqual(storage.changeSkillPracticeDraft(saved,draft,null).skillPractices,[])
  assert.deepEqual(done.history,initial.history)
})

test('reopened journal renders persisted partial inputs and explicit draft actions', () => {
  const draft={id:'draft-1',skillId:'weighted-pull-up',value:'8',weight:'10',sets:'',notes:'Incomplete entry',quality:'Controlled'}
  const html=renderToStaticMarkup(createElement(Page,{records:[],practices:[],draft,canSave:true,onSave:async()=>true,onSavePractice:async()=>true,onSaveDraft:async()=>true,onBack:()=>{},onOpenIso:()=>{}}))
  assert.match(html,/Saved draft available/)
  assert.match(html,/Incomplete entry/)
  assert.match(html,/id="practice-weight"[^>]*value="10"/)
  assert.match(html,/Discard saved draft/)
  assert.match(html,/No practice results recorded/)
})


test('observer stopwatch uses monotonic elapsed time, excludes pauses and ignores invalid clock samples', () => {
  const empty=journey.emptyObservationClock
  const started=journey.startObservationClock(empty,1000)
  const sampled=journey.sampleObservationClock(started,1250)
  assert.equal(journey.observationSeconds(sampled),0.25)
  assert.equal(journey.startObservationClock(sampled,2000),sampled)
  assert.equal(journey.sampleObservationClock(sampled,1100),sampled)
  assert.equal(journey.sampleObservationClock(sampled,NaN),sampled)
  const paused=journey.pauseObservationClock(sampled,1500)
  assert.deepEqual(paused,{elapsedMs:500,runningSince:null})
  assert.equal(journey.sampleObservationClock(paused,6000),paused)
  const resumed=journey.startObservationClock(paused,6000)
  assert.equal(journey.observationSeconds(journey.pauseObservationClock(resumed,7250)),1.75)
  assert.deepEqual(empty,{elapsedMs:0,runningSince:null})
  const capped=journey.sampleObservationClock(started,1000+86400001)
  assert.deepEqual(capped,{elapsedMs:86400000,runningSince:null})
  assert.equal(journey.startObservationClock(capped,86402000),capped)
})

test('stopwatch is an optional timed-observation control and never auto-fills a reopened draft', () => {
  const props={records:[],practices:[],canSave:true,onSave:async()=>true,onSavePractice:async()=>true,onSaveDraft:async()=>true,onBack:()=>{},onOpenIso:()=>{}}
  const draft={id:'draft-timed',skillId:'l-sit',value:'10.5',weight:'',sets:'',notes:'Previously observed',quality:'Not specified'}
  const html=renderToStaticMarkup(createElement(Page,{...props,draft}))
  assert.match(html,/Optional observation stopwatch/)
  assert.match(html,/No duration target/)
  assert.match(html,/Pauses when the page is hidden/)
  assert.match(html,/id="practice-value"[^>]*value="10.5"/)
  assert.match(html,/0.00 s/)
  assert.doesNotMatch(renderToStaticMarkup(createElement(Page,props)),/Optional observation stopwatch/)
  assert.doesNotMatch(renderToStaticMarkup(createElement(Page,{...props,draft:{...draft,quality:'Stopped due to discomfort'}})),/Optional observation stopwatch/)
})


test('foundation references resolve to the existing catalogue for all six paths without prescribing work', () => {
  assert.deepEqual(Object.keys(foundations.foundationLinks).sort(),journey.skillPaths.map(path=>path.id).sort())
  for (const path of journey.skillPaths) {
    const rows=foundations.getSkillFoundations(path.id)
    assert.equal(rows.length,foundations.foundationLinks[path.id].length)
    assert.ok(rows.length>0)
    for(const row of rows) {
      assert.equal(row.lastObserved,null)
      assert.equal(row.name,isoModule.isoTemplates[row.template].movements.find(m=>m.id===row.movementId).name)
      assert.equal('sets' in row,false)
      assert.equal('target' in row,false)
    }
  }
})

test('foundation history uses only actually logged saved parts, including partial sessions, without mutating records', () => {
  const entry={id:'2026-11-24:upper-mobility',template:'upper-mobility',date:'2026-11-24',original:'2026-11-24',skipped:false}
  const earlier=Date.UTC(2026,10,24,12)
  const later=earlier+86400000
  const session=isoModule.startSession(entry,1,earlier-1000)
  const index=session.exercises.findIndex(ex=>ex.movement.id==='wrist-flexors')
  const logged=isoModule.setPart({...session,index},0,0,{value:12,done:true})
  const partial=isoModule.finishSession(logged,earlier)
  assert.equal(partial.status,'partial')
  const skipped={...partial,endedAt:later,exercises:partial.exercises.map(ex=>ex.movement.id==='wrist-flexors'?{...ex,skipped:true}:ex)}
  const iso={...isoModule.initialIso(),active:logged,history:[skipped,partial]}
  const before=JSON.stringify(iso)
  const rows=foundations.getSkillFoundations('push',iso)
  assert.equal(rows.find(row=>row.movementId==='wrist-flexors').lastObserved,isoModule.dateKey(new Date(earlier)))
  assert.equal(rows.find(row=>row.movementId==='wrist-extensors').lastObserved,null)
  assert.equal(foundations.getSkillFoundations('push',{...iso,history:[]}).find(row=>row.movementId==='wrist-flexors').lastObserved,null)
  assert.equal(JSON.stringify(iso),before)
  const html=renderToStaticMarkup(createElement(Page,{iso,records:[],practices:[],canSave:true,onBack:()=>{},onOpenIso:()=>{},onSave:async()=>true,onSaveDraft:async()=>true,onSavePractice:async()=>true}))
  assert.match(html,/Related IsoTeFle foundations/)
  assert.match(html,/Existing movement references, not additional exercises/)
  assert.match(html,/Last logged:/)
  assert.match(html,/No saved observation/)
})


test('milestone reviews are independent, reversible, validated and preserve commit order', () => {
  const a={id:'review-1',pathId:'pull',status:'Practising',notes:'Familiar movement',recordedAt:1700000000000}
  const b={...a,id:'review-2',pathId:'push',status:'Learning'}
  const c={...a,id:'review-3',status:'Paused',recordedAt:a.recordedAt-1000}
  const first=journey.appendSkillReview([],null,a)
  const second=journey.appendSkillReview(first,null,b)
  const third=journey.appendSkillReview(second,a.id,c)
  assert.deepEqual(journey.skillPathReviews(third,'pull'),[c,a])
  assert.deepEqual(journey.skillPathReviews(third,'push'),[b])
  assert.deepEqual(first,[a])
  assert.throws(()=>journey.appendSkillReview(third,a.id,{...c,id:'review-4'}),/changed/)
  assert.throws(()=>journey.appendSkillReview(third,c.id,c),/duplicate/)
  for(const bad of [{...a,pathId:'unknown'},{...a,status:'Advanced unlocked'},{...a,notes:'x'.repeat(501)},{...a,recordedAt:NaN},{...a,id:''}]) assert.equal(journey.isSkillReview(bad),false)
  const initial=storage.createInitialData()
  assert.deepEqual(initial.skillReviews,[])
  const old={...initial};delete old.skillReviews
  assert.deepEqual(storage.normalizeAppData(old).skillReviews,[])
  assert.equal(storage.isAppData({...initial,skillReviews:third}),true)
  assert.equal(storage.isAppData({...initial,skillReviews:[a,a]}),false)
  assert.equal(storage.isAppData({...initial,skillReviews:null}),false)
})

test('milestone panels show independent saved reflections without awarding progression', () => {
  const reviews=[{id:'review-1',pathId:'pull',status:'Practising',notes:'Synthetic coach reflection',recordedAt:1700000000000},{id:'review-2',pathId:'pull',status:'Paused',notes:'Resting',recordedAt:1700000001000}]
  const html=renderToStaticMarkup(createElement(Page,{records:[],practices:[],reviews,canSave:true,onSaveReview:async()=>true,onSave:async()=>true,onSaveDraft:async()=>true,onSavePractice:async()=>true,onBack:()=>{},onOpenIso:()=>{}}))
  assert.match(html,/Milestone review · Paused/)
  assert.equal((html.match(/Milestone review · Unassessed/g)??[]).length,5)
  assert.match(html,/Synthetic coach reflection/)
  assert.match(html,/A status is not clearance/)
  assert.match(html,/Save milestone review/)
})


test('training context distinguishes logged work from unfinished, skipped, future and out-of-window entries', () => {
  const now = new Date(2026,10,28,12)
  const time = now.getTime()-1000
  const date = isoModule.dateKey(now)
  const initial = storage.createInitialData()
  const entry={id:`${date}:upper-mobility`,template:'upper-mobility',date,original:date,skipped:false}
  const active=isoModule.startSession(entry,1,time-1000)
  const observed=isoModule.setPart(active,0,0,{value:12,done:true})
  const partial=isoModule.finishSession(observed,time)
  const gym={id:'gym1',workoutName:'Saved gym workout',completedAt:time,exercises:[{sets:[{completed:true,reps:5}]}]}
  const record={...pull,id:'practice1',recordedAt:time,quality:'Controlled'}
  const data={...initial,currentWorkout:{template:{name:'Open gym session'}},history:[gym,{...gym,id:'empty',workoutName:'Empty gym record',exercises:[{sets:[{completed:false,reps:10}]}]},{...gym,id:'future',completedAt:now.getTime()+1,workoutName:'Future gym record'},{...gym,id:'old',completedAt:new Date(2026,10,20,12).getTime(),workoutName:'Old gym record'}],isoTeFle:{...initial.isoTeFle,active,history:[partial,{...partial,entry:{...entry,skipped:true}}]},skillPractices:[record,{...record,id:'practice2'},{...record,id:'future',recordedAt:now.getTime()+1}],skillPracticeDraft:{id:'draft'}}
  const before=JSON.stringify(data)
  const result=trainingContext.getSkillTrainingContext(data,now)
  assert.equal(result.scheduledGym,null)
  assert.equal(result.gymOpen,'Open gym session')
  assert.ok(result.isoOpen)
  assert.equal(result.journalDraft,true)
  assert.equal(result.days.length,7)
  assert.equal(result.days[6].date,'2026-11-22')
  assert.deepEqual(result.days[0].gym,['Saved gym workout'])
  assert.equal(result.days[0].iso.length,1)
  assert.match(result.days[0].iso[0],/partial record/)
  assert.deepEqual(result.days[0].observations,['Strict pull-up'])
  assert.ok(result.days.slice(1).every(day=>!day.gym.length&&!day.iso.length&&!day.observations.length))
  assert.equal(JSON.stringify(data),before)
})

test('training context renders rest, actual records and clear observation overlap caveats', () => {
  const now=new Date(2026,10,28,12)
  const initial=storage.createInitialData()
  const data={...initial,history:[{workoutName:'Synthetic gym record',completedAt:now.getTime()-1000,exercises:[{sets:[{completed:true,reps:3}]}]}]}
  const html=renderToStaticMarkup(createElement(Page,{trainingSource:data,today:now,records:[],practices:[],canSave:true,onBack:()=>{},onOpenIso:()=>{},onSave:async()=>true,onSaveDraft:async()=>true,onSavePractice:async()=>true}))
  assert.match(html,/Scheduled gym rest/)
  assert.match(html,/Synthetic gym record/)
  assert.match(html,/Missing records do not prove rest/)
  assert.match(html,/not additional sessions/)
  assert.match(html,/No saved observations for this log date/)
  assert.match(html,/Recent log date/)
})

test('compact skill map exposes one path and one view while keeping other panels mounted', () => {
  const props={records:[pull],practices:[],canSave:true,onSave:async()=>true,onSavePractice:async()=>true,onSaveDraft:async()=>true,onSaveReview:async()=>true,onBack:()=>{},onOpenIso:()=>{}}
  const html=renderToStaticMarkup(createElement(Page,props))
  assert.match(html,/aria-label="Calisthenics views"/)
  assert.match(html,/aria-pressed="true" aria-controls="journey-view-map"/)
  assert.equal((html.match(/aria-controls="journey-view-/g)??[]).length,4)
  assert.equal((html.match(/aria-controls="journey-path-/g)??[]).length,6)
  assert.match(html,/aria-pressed="true" aria-controls="journey-path-pull"/)
  assert.match(html,/id="journey-path-push" hidden=""/)
  assert.match(html,/id="journey-view-profile"[^>]*hidden=""/)
  assert.match(html,/id="journey-view-practice"[^>]*hidden=""/)
  assert.match(html,/id="journey-value"[^>]*value="12"/)
  assert.match(html,/Previously recorded/)
  const draft={id:'draft-timed',skillId:'l-sit',value:'10.5',weight:'',sets:'',notes:'Previously observed',quality:'Not specified'}
  const reopened=renderToStaticMarkup(createElement(Page,{...props,draft}))
  assert.match(reopened,/aria-pressed="true" aria-controls="journey-view-practice"/)
  assert.match(reopened,/id="journey-view-map"[^>]*hidden=""/)
  assert.match(reopened,/Saved draft/)
  assert.match(reopened,/id="practice-value"[^>]*value="10.5"/)
})
