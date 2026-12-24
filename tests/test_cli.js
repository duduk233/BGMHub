'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const vm = require('node:vm');
const {sceneLinks} = require('../web/scene_links');
const {prepare} = require('../core/search');
const doc = require('../examples/library.json');
const request = require('../examples/query.json');
const root = path.resolve(__dirname, '..');
const cli = path.join(root, 'find.js');
const library = path.join(root, 'examples/library.json');
const query = path.join(root, 'examples/query.json');

function run(args, input, expected = 0) {
  const res = spawnSync(process.execPath, [cli, ...args], {encoding: 'utf8', input, cwd: os.tmpdir()});
  assert.equal(res.status, expected, res.stderr);
  return res.stdout;
}

test('documented example works from any directory, file and stdin give identical answers', () => {
  assert.match(run(['--demo']), /cue-A.*3–21/);
  assert.match(run(['--help']), /--record/);
  const output = run([library, query]);
  assert.equal(run([library, '-'], '\uFEFF' + JSON.stringify(request)), output);
  const {hits} = JSON.parse(output);
  assert.deepEqual(hits.map(h => [h.id, h.start_ms, h.end_ms, h.uncertain]), [
    ['cue-A', 3000, 21000, false], ['cue-B', 0, 18000, false], ['cue-C', 0, 18000, true]
  ]);
  assert.equal(hits[0].turns[0].at_ms, 13000);
  assert.deepEqual(hits[0].joins[0].shared, ['timbre.弓弦群']);
  assert.equal(hits[0].joins[0].delta_lu, null);
});

test('record → restore → compare; refuse to overwrite a previous export', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bgmhub-cli-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const files = [1, 2].map(rank => {
    const file = path.join(dir, `依据 ${rank}.json`);
    run([library, query, '--record', String(rank), '--out', file]);
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(sceneLinks(doc, prepare(doc), []).restore(saved).rank, rank);
    return file;
  });
  const previous = fs.readFileSync(files[0]);
  run([library, query, '--record', '2', '--out', files[0]], undefined, 1);
  assert.deepEqual(fs.readFileSync(files[0]), previous);
  assert.equal(JSON.parse(run([library, '--join', ...files])).span_ms, 1000);
  run(['--profile', '../bad', library, '--schema'], undefined, 1);
});

test('adapter: numeric ordering, reserved playback fields and extension roles on fictional data', () => {
  const adapter = require('../libraries/miliastra/adapter');
  const common = require('../core/tags.json');
  const ext = require('../libraries/miliastra/tags.json');
  const spec = {tags: common.tags, groups: [...common.groups, ...ext.groups]};
  const fields = [...spec.tags.map(t => t.id), ...spec.groups.flatMap(g => g.terms.map(w => g.prefix + '.' + w))];
  const tracks = [10, 2].map(bgm_id => ({bgm_id, title: 'fixture', duration_ms: 25000, segments: []}));
  const api = adapter.prepare({spec, fields, tracks});
  const hits = api.find({phases: [{ms: 1000}]});
  assert.deepEqual(hits.map(h => h.bgm_id), [2, 10]);
  assert.equal(hits[0].node_params, null);
  assert.equal(hits[0].game_range, null);
  assert.throws(() => api.compile([{ms: 1000, must: [ext.groups[0].terms[0]]}]));
  for (const example of [...require('../libraries/miliastra/queries.json'), require('../libraries/miliastra/rescue.json')]) {
    api.compile(example.request.phases, example.request);
  }
});

test('cloud preview uses numeric MP3 keys and caps album tails without changing the local view', () => {
  const source = fs.readFileSync(path.join(root, 'libraries/miliastra/view.js'), 'utf8');
  const makeView = vm.runInNewContext(source + '\nlibraryView', {__RESCUE__: {request: {}}});
  const album = {bgm_id: 11, preview_source: 'album', album_end_ms: 9000, game_file: 'local.wav'};
  const game = {bgm_id: 15, preview_source: 'game', album_end_ms: 5000};
  const doc = {info: {clock: 'game_file_7.3'}, tracks: [album, game]};
  const view = prefix => makeView(doc, [{request: {}}, {request: {}}], prefix);
  const remote = view('https://example.org/bgm/');
  assert.equal(remote.audio(album), 'https://example.org/bgm/11.mp3');
  assert.equal(remote.audio(game), 'https://example.org/bgm/15.mp3');
  assert.equal(remote.previewEnd(album), 9000);
  assert.equal(remote.previewEnd(game), null);
  assert.equal(remote.actions, null);
  assert.equal(view('local/').audio(album), 'local.wav');
  assert.equal(view('local/').previewEnd(album), null);
  assert.throws(() => view('https://example.org/bgm'));
  doc.tracks.push({bgm_id: 19});
  assert.throws(() => view('https://example.org/bgm/'));
});
