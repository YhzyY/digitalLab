'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
require('./ilab.cjs');
require('../station-board.js');
require('../station.js');
const {plan} = globalThis.stationBoard;
const {steps,modules} = globalThis.cityExperiment;

test('the whiteboard uses the course order even before a task has been opened', ()=>{
  const start = plan(0);
  assert.equal(start.follow,1);
  assert.equal(start.marked,0);
  assert.deepEqual(start.notes.map(note=>note.title),steps.map(step=>step.title));
  assert.deepEqual(start.notes.filter(note=>note.available).map(note=>note.n),[1]);
  assert.equal(new Set(start.notes.map(note=>note.colour)).size,modules.length);
});

test('a committed task gets one animated check, and the next note crosses module boundaries', ()=>{
  for (const {number:n} of steps) {
    const state=plan(n,n,n);
    assert.equal(state.marked,n);
    assert.equal(state.target,Math.min(n+1,steps.length));
    assert.equal(state.last,n===steps.length);
    assert.equal(state.notes.filter(note=>note.next).length,1);
    assert.equal(state.notes.filter(note=>note.done).length,n);
    assert.equal(state.notes.filter(note=>note.available).length,state.target);
    assert.equal(plan(n,n).marked,0);
  }
});

test('reviewing or resetting earlier work cannot re-animate a stale check or unlock later notes', ()=>{
  const state=plan(5,6,6);
  assert.equal(state.marked,0);
  assert.equal(state.target,6);
  assert.equal(state.notes[5].done,false);
  assert.equal(state.notes[6].available,false);
  assert.equal(plan(5,2).follow,2);
  assert.equal(plan(5,2).target,6);
  assert.equal(plan(5,2,2).marked,0);
});
test('repositioning controls holds navigation at the survey until the new fixes are saved', () => {
  const {progressOf}=globalThis.stationBoard;
  const draft={answers:steps.slice(0,6).map(s=>s.options[0][0]),tasks:{4:[]},surveyPoints:[{rtk:true},{rtk:false}]};
  assert.equal(progressOf(draft),3);
  draft.surveyPoints[1].rtk=true;
  assert.equal(progressOf(draft),3);
  draft.tasks[4]=['control'];
  assert.equal(progressOf(draft),6);
  assert.equal(progressOf({answers:draft.answers,surveyPoints:[{kind:'control'}]}),6);
});
test('each desk briefing opens and ends with the lead, with the new engineer asking the questions',()=>{
  const {lines}=globalThis.stationStory;
  for(const {number,title} of steps){
    const script=lines(number);
    assert.equal(script.at(-1).speaker,'组长');
    assert.ok(script.length>=3);
    script.forEach(({speaker,heading,text},i)=>{
      assert.equal(heading,title);
      assert.equal(speaker,i%2?'工程师':'组长');
      if(i%2)assert.match(text,/？/);
    });
  }
  const welcome=lines(1,{intro:true});
  assert.match(welcome[0].text,/数字孪生城市.*工程师.*组长/);
  assert.match(welcome.map(l=>l.text).join(''),/西岸/);
  assert.match(lines(2,{scope:'river'})[0].text,/滨水测区/);
  assert.match(lines(2,{scope:'manual'})[0].text,/手动/);
  assert.doesNotMatch(lines(2)[0].text,/手动/);
  assert.match(lines(4,{reposition:true})[1].text,/？/);
  assert.match(lines(4)[2].text,/检查点/);
  assert.match(lines(steps.length,{closing:true})[1].text,/家长/);
});
