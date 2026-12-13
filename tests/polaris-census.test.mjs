import test from "node:test";import assert from "node:assert/strict";import {census,critical} from "../polaris-census.mjs";
const e=(id,extra={})=>({id,patientId:id,status:"waiting",arrivalAt:{seconds:1},...extra});
test("closed visits excluded",()=>assert.equal(census([e("1"),e("2",{status:"discharged"})],[]).summary.total,1));
test("waiting scope includes triage, excludes treatment",()=>assert.deepEqual(census([e("1"),e("2",{status:"triage"}),e("3",{status:"treatment"})],[],{waiting:true}).rows.map(x=>x.id),["1","2"]));
test("missing and blank acuity not critical",()=>{assert.equal(critical(e("1",{triage:{acuity:""}})),false);assert.equal(critical(e("2",{triage:{acuity:2}})),true)});
test("priority order uses documented acuity then arrival",()=>assert.deepEqual(census([e("a"),e("b",{initialPriority:"critical",arrivalAt:{seconds:3}})],[]).rows.map(x=>x.id),["b","a"]));
test("search, provider filter and census totals",()=>{const r=census([e("1",{room:"ER 4"}),e("2",{providerUid:"doc"})],[{id:"1",firstName:"Sample",lastName:"Patient"}],{term:"sample ER",filter:"unassigned"});assert.equal(r.rows.length,1);assert.equal(r.summary.total,2)});
