import {defineConfig} from 'vitest/config';
export default defineConfig({test:{environment:'node',include:['scripts/atlas_v2_queue_projection.test.mjs','scripts/atlas_v2_record_projection.test.mjs','scripts/atlas_v2_release_delta.test.mjs','scripts/atlas_v2_new_climbing.test.mjs','scripts/atlas_v2_track_projection.test.mjs']}});
