import json
import unittest
import tempfile
from pathlib import Path
from scripts.sync import parse,save

class SyncTests(unittest.TestCase):
    def test_split_stream(self):
        chunks=['Artificial Analysis Intelligence Index v5.1.1 "initialModels":[{"id":', '"test"}]']
        html=''.join('<script>self.__next_f.push([1,'+json.dumps(s)+'])</script>' for s in chunks)
        self.assertEqual(parse(html), ([{"id":"test"}],"5.1.1"))

    def test_bad_response_preserves_old_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            file=Path(tmp)/"data.json"
            models=[dict(id=i,cost=i,time=i+1) for i in range(40)]
            save(dict(models=models), file)
            original=file.read_bytes()
            for rows in [models[:24],models+models, [dict(m,time=None) for m in models]]:
                with self.assertRaises(ValueError):
                    save(dict(models=rows),file)
                self.assertEqual(original,file.read_bytes())
        with self.assertRaises(ValueError):
            parse("<html>error</html>")
