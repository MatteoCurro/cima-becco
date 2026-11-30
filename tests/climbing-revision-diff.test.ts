import {describe,expect,it} from 'vitest';
import {diffClimbingProposal,diffClimbingVersions} from '../src/lib/climbingRevisionDiff';

describe('reversible climbing editorial history',()=>{
 it('compares only explicitly changed fields, preserving unchanged source facts',()=>{
  const existing={name:'Parete del Becco',gradeReported:'6b',lengthReportedM:23};
  const patch={gradeReported:'6b+',boltsCountReported:9};
  expect(diffClimbingProposal(existing,patch)).toEqual([
   {key:'boltsCountReported',before:null,after:'9',change:'added'},
   {key:'gradeReported',before:'6b',after:'6b+',change:'changed'},
  ]);
 });
 it('differentiates zero from missing while allowing explicit removal',()=>{
   const entries=diffClimbingProposal({boltsCountReported:0,orientation:'N'},{
    boltsCountReported:0,orientation:null,
   });
   expect(entries).toEqual([{key:'orientation',before:'N',after:null,change:'removed'}]);
 });
 it('compares previous and restored snapshots without erasing old revisions',()=>{
  expect(diffClimbingVersions({name:'A',lengthReportedM:23},{
    name:'A',gradeReported:'7a'
  })).toEqual([
   {key:'gradeReported',before:null,after:'7a',change:'added'},
   {key:'lengthReportedM',before:'23',after:null,change:'removed'},
  ]);
 });
});
