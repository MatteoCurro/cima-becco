import type {AtlasFieldSpec} from './atlasV2Cms';
import type {AtlasFields} from './editorialCms';
export function applyRevisionFields(record:Record<string,unknown>,specs:readonly AtlasFieldSpec[],fields:AtlasFields):Record<string,unknown>;
