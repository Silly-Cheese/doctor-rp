import test from "node:test";import assert from "node:assert/strict";import {clinicalQueue,serviceMatches} from "../polaris-orders.mjs";
test("department and status filters compose",()=>{assert.equal(clinicalQueue([{category:"laboratory",status:"ordered"},{category:"imaging",status:"ordered"},{category:"laboratory",status:"complete"}],{category:"laboratory",status:"open"}).total,1)});
test("STAT first without mutating input",()=>{const a=[{id:"a",priority:"routine"},{id:"b",priority:"stat"}];assert.equal(clinicalQueue(a).rows[0].id,"b");assert.equal(a[0].id,"a")});
test("all historical results accessible",()=>{const a=Array.from({length:81},(_,id)=>({id}));assert.equal(clinicalQueue(a,{kind:"results",page:4}).rows.length,6)});
test("reviewed abnormal remains searchable",()=>assert.equal(clinicalQueue([{status:"reviewed",abnormal:true}],{kind:"results",status:"abnormal"}).total,1));
test("service search preserves billing-linked choice object",()=>{const a={group:"lab",name:"Sample service",serviceCode:"LAB1",catalogId:"rate"};assert.equal(serviceMatches([a],"lab","lab1")[0],a)});
