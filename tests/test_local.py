import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

project=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(project))
from core.annotation import blocks,validate,validate_full_review
from core.audio import quantize
from index_local import build
from libraries.local import catalog
from libraries.local.catalog import fields_for,read,segments
from web.render import collection_nav,render


class LocalTests(unittest.TestCase):
    def test_public_album_can_bundle_the_timeline_and_shared_mixer(self):
        profile=project/'libraries/local'
        doc={'info':{'format':'genshin-pv-web-1'}}
        _,plain=render(doc,profile)
        _,page=render(doc,profile,audio_prefix='https://library.invalid/',timeline=True)
        self.assertNotIn('function setupTimeline(',plain)
        for part in ('function setupTimeline(', 'function sequenceTransport(', 'function prepareStitch(',
                     'function libraryFiles(', 'function mixLevels(', '下载拼接 WAV'):
            self.assertIn(part,page)
        for part in ('用本机曲库导出', '127.0.0.1:18773'):
            self.assertNotIn(part,page)

    @patch.object(catalog,'measure',return_value=(1000,[]))
    def test_full_review_survives_import_and_is_required_at_publication(self,measure):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory)
            (root/'demo.ogg').write_bytes(b'fixture')
            spec=root/'spec.json'
            spec.write_text('{"tags":[{"id":"cue.rain"}],"requireFullReview":true}',encoding='utf8')
            side=root/'demo.ogg.bgm.json'
            seg=dict(start_ms=0,end_ms=1000,values={'cue.rain':0},evidence='弦声收细',feeling='平静',
                     scene='远景',scene_note='镜头拉远',entry='长音接入',exit='弦音消退',risk=None)
            data=dict(segments=[seg],arc='由密转疏',filter_windows={'0':[dict(start_ms=0,end_ms=1000)]})
            def write():
                side.write_text(json.dumps(data),encoding='utf8')
                return catalog.catalog(root.resolve(),spec)['tracks']
            track,=write()
            self.assertEqual(track['segments'][0],dict(seg,values='0'))
            self.assertEqual(track['arc'],data['arc'])
            self.assertEqual(track['filter_windows'],data['filter_windows'])
            for key in ('feeling','scene','scene_note','entry','exit','risk','evidence'):
                old=seg.pop(key)
                with self.assertRaisesRegex(ValueError,key):
                    write()
                seg[key]=old
            track['segments'][0]['alignment_only']=True
            with self.assertRaisesRegex(ValueError,'alignment'):
                validate_full_review([track])
            seg['end_ms']=900
            with self.assertRaisesRegex(ValueError,'coverage'):
                write()
            seg['end_ms']=1000
            data['arc']=' '
            with self.assertRaisesRegex(ValueError,'arc'):
                write()

    def test_collection_navigation_only_links_named_siblings(self):
        html=collection_nav('A & B',['A & B','Other #1'])
        self.assertIn('aria-current="page">A &amp; B',html)
        self.assertIn('href="../Other%20%231/bgmhub.html"',html)
        for bad in ('../x','..','.',r'a\b','file:bad','A & B',''):
            with self.assertRaises(ValueError):
                collection_nav('A & B',['A & B',bad])

    @patch.object(catalog,'measure',return_value=(1000,[]))
    def test_versioned_collection_keeps_independent_votes(self,measure):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory)
            (root/'a.ogg').write_bytes(b'fixture')
            spec=root/'spec.json'
            spec.write_text('{"tags":[{"id":"cue.rain"}],"sourceFields":["version"]}',encoding='utf8')
            side=root/'a.ogg.bgm.json'
            span=dict(start_ms=0,end_ms=1000,values={'cue.rain':0},boundary='track')
            data=dict(source={'version':'2.0'},segments=[span],repeats=[dict(span,values={'cue.rain':2})])
            side.write_text(json.dumps(data),encoding='utf8')
            result=build(root,spec,collections=[root.name,'Other'])
            self.assertEqual(result['segments'],1)
            track=read(root/'bgmhub.json')['tracks'][0]
            self.assertEqual(track['source']['version'],'2.0')
            self.assertEqual(track['segments'][0]['values'],'0')
            self.assertEqual(track['repeats'][0]['values'],'2')
            self.assertIn('../Other/bgmhub.html',(root/'bgmhub.html').read_text(encoding='utf8'))
            for bad in (dict(data,source={'version':2}),dict(data,repeats=[span,span])):
                side.write_text(json.dumps(bad),encoding='utf8')
                with self.assertRaises(ValueError):
                    build(root,spec)

    def test_demo_is_self_contained_and_does_not_overwrite(self):
        with tempfile.TemporaryDirectory() as directory:
            page = Path(directory) / '示例.html'
            cmd = [sys.executable, '-X', 'utf8', project / 'index_local.py', '--demo', page]
            subprocess.run(cmd, check=True, cwd=directory, capture_output=True)
            html = page.read_text(encoding='utf8')
            self.assertIn('MIT License', html)
            self.assertIn('cue-A', html)
            self.assertNotIn('bgm_id', html)
            self.assertNotIn('<script src=', html)
            self.assertNotRegex(html, r'__[A-Z_]+__')
            # Parse the actual inline scripts as browser globals and replay the sample.
            check = r'''
                const vm = require('node:vm'), assert = require('node:assert/strict');
                const html = require('node:fs').readFileSync(process.argv[1], 'utf8');
                const blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
                assert.equal(blocks.length, 4);
                const ctx = vm.createContext({});
                for (const block of blocks.slice(0, -1)) vm.runInContext(block, ctx);
                const player = blocks.at(-1);
                new vm.Script(player);
                vm.runInContext(player.slice(0, player.indexOf('const $=')), ctx);
                const hit = vm.runInContext('api.find(scenes[0].request)[0]', ctx);
                assert.deepEqual([hit.id, hit.start_ms, hit.end_ms], ['cue-A', 3000, 21000]);
            '''
            subprocess.run(['node', '-e', check, page], check=True, cwd=directory)
            page.write_text('keep', encoding='utf8')
            self.assertNotEqual(subprocess.run(cmd, cwd=directory, capture_output=True).returncode, 0)
            self.assertEqual(page.read_text(encoding='utf8'), 'keep')

    def test_missing_r128_cells_keep_their_time_slots(self):
        self.assertEqual(quantize([0,0,0,-21.41,None,float('-inf'),-9.8]),
                         [None,None,None,-214,None,None,-98])

    def test_partial_segments(self):
        row=dict(start_ms=10,end_ms=20,values={'cue.a':2})
        self.assertEqual(segments([row],['cue.a','cue.b'],20)[0]['values'],'2?')
        for bad in [[row,row],[dict(row,start_ms=-1)],[dict(row,end_ms=21)],
                    [dict(row,values={'unknown':0})],[dict(row,values={'cue.a':3})]]:
            with self.assertRaises(ValueError):
                segments(bad,['cue.a'],20)

    def test_dictionary_conflicts(self):
        with self.assertRaises(ValueError):
            fields_for({'tags':[{'id':'a.wind'},{'id':'b.wind'}]})

    def test_optional_answers_and_silent_control(self):
        self.assertEqual(list(blocks(0,24000)),[(0,16000),(16000,24000)])
        job=dict(task='t',start_ms=0,end_ms=1000,fields=['a','b'])
        answer=dict(task='t',heard_ms=1000,segments=[dict(start_ms=0,end_ms=1000,values='1?',evidence='test')])
        validate(answer,job)
        with self.assertRaises(ValueError):
            validate(answer,dict(job,kind='silence'))

    @patch.object(catalog,'measure',return_value=(500,[None,None,None,-240,-250]))
    def test_folder_cache_unknowns_html_escaping_and_stale_sidecar(self,measure):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder)
            (root/'spec.json').write_text('{"tags":[{"id":"mood.quiet"}]}',encoding='utf8')
            (root/'a.wav').write_bytes(b'fixture')
            run=lambda:build(root,root/'spec.json')
            self.assertEqual(run()['segments'],0)
            before=read(root/'bgmhub.json')
            self.assertEqual(before['default_ms'],500)
            side=root/'a.wav.bgm.json'
            data=dict(sha256=before['tracks'][0]['sha256'],id='cue',title='</script><x>',
                      segments=[dict(start_ms=0,end_ms=500,values={'mood.quiet':1})])
            side.write_text(json.dumps(data),encoding='utf8')
            self.assertNotEqual(run()['fingerprint'],before['info']['fingerprint'])
            measure.assert_called_once()
            page=(root/'bgmhub.html').read_text(encoding='utf8')
            self.assertNotIn('</script><x>',page)
            self.assertNotIn('bgm_id',page)
            self.assertNotIn('千星',page)
            (root/'a.wav').write_bytes(b'changed')
            with self.assertRaises(ValueError):run()
            self.assertEqual(page,(root/'bgmhub.html').read_text(encoding='utf8'))

    def test_existing_unrelated_file_is_preserved(self):
        with tempfile.TemporaryDirectory() as folder:
            path=Path(folder)/'bgmhub.html'
            path.write_text('keep',encoding='utf8')
            with self.assertRaises(ValueError):build(path.parent)
            self.assertEqual(path.read_text(encoding='utf8'),'keep')

    def test_invalid_sidecar_reports_which_file_without_publishing(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / 'bad.wav').write_bytes(b'fixture')
            side = root / 'bad.wav.bgm.json'
            for invalid in ('{', '[]', '{"segments":"oops"}'):
                side.write_text(invalid, encoding='utf8')
                with self.assertRaisesRegex(ValueError, 'bad.wav.bgm.json'):
                    build(root)
                self.assertFalse((root / 'bgmhub.json').exists())

    @patch.object(catalog,'measure',return_value=(500,[None,None,None,-240,-250]))
    def test_shared_audio_reuses_measurement_but_rejects_edited_index(self,measure):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder)
            for name in ('one.wav','two.wav'):
                (root/name).write_bytes(b'fixture')
            self.assertEqual(build(root)['tracks'],2)
            measure.assert_called_once()
            path=root/'bgmhub.json'
            doc=read(path)
            doc['tracks'][0]['loudness'][3]=42
            path.write_text(json.dumps(doc),encoding='utf8')
            with self.assertRaises(ValueError):build(root)
