import { readFile, writeFile } from 'node:fs/promises';

if (process.env.GITHUB_ACTIONS !== 'true' || process.env.CI !== 'true') {
  throw new Error('This scratch-worktree mount is intended only for GitHub Actions.');
}
const path = new URL('../src/components/GymsPage.tsx', import.meta.url);
const source = await readFile(path, 'utf8');
const importAnchor = "import './GymsPage.scss';";
const sectionsAnchor = "    sections={[\n";
if (source.includes('GymPublicBoard') || source.split(importAnchor).length !== 2 ||
      source.split(sectionsAnchor).length !== 2) {
  throw new Error('Gym dossier integration changed; inspect it instead of applying an unreviewed patch.');
}
const result = source
  .replace(importAnchor, importAnchor + "\nimport { GymPublicBoard } from './GymPublicBoard';")
  .replace(sectionsAnchor, sectionsAnchor + "      { id: 'bacheca', title: 'BACHECA.', content: <GymPublicBoard gymId={gym.id} /> },\n");
await writeFile(path, result, 'utf8');
