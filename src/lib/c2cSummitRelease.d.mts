import type { PublishedSummit } from './summitRelease';
export function validC2cSummit(value:unknown):value is PublishedSummit;
export function c2cSummitRows(release:unknown):PublishedSummit[];
export function c2cSummitFromPayload(payload:unknown,description?:string):PublishedSummit;
