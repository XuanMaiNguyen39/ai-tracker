"""Run with: python3 -m unittest tests/test_scan.py

The fake secrets are assembled at run time so the scan does not stop on this file.
"""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
from scan import SECRETS, find

FAKES = {
    "Claude key or token": "sk-" + "ant-api03-" + "x" * 30,
    "GitHub token": "gh" + "p_" + "a1" * 18,
    "Vercel token": "vc" + "p_" + "a1" * 15,
    "Resend key": "re" + "_AbCd1234_" + "z9" * 10,
    "AWS access key": "AK" + "IA" + "ABCD1234" * 2,
    "private key": "-----BEGIN " + "RSA PRIVATE KEY-----",
    "database address with a password": "postgres" + "ql://owner:" + "hunter2@db.example.com/main",
    "secret written into a file": "client_" + 'secret = "' + "q7" * 12 + '"',
    "personal email address": "someone" + "@gmail" + ".com",
}


class Scan(unittest.TestCase):
    def test_every_kind_is_caught_without_printing_it(self):
        self.assertEqual(set(FAKES), set(SECRETS))
        for kind, fake in FAKES.items():
            with self.subTest(kind):
                problems = find("a.ts", f"ok\nx {fake} y", [])
                self.assertIn(f"a.ts:2: {kind}", problems)
                self.assertNotIn(fake, " ".join(problems))

    def test_names_match_whole_words_in_any_case(self):
        self.assertTrue(find("a.md", "Work for ACME ltd", ["Acme Ltd"]))
        self.assertTrue(find("docs/acme.md", "", ["Acme"]))
        self.assertFalse(find("a.md", "acmeology", ["Acme"]))

    def test_forbidden_files(self):
        for path in (".env", "web/.env.local", "x.pem", ".confidential-names"):
            self.assertTrue(find(path, "", []), path)
        self.assertFalse(find(".env.example", "DATABASE_URL=", []))

    def test_ordinary_text_passes(self):
        self.assertFalse(find("a.md", "The API key lives in Vercel. token = process.env.TOKEN", ["Acme"]))


if __name__ == "__main__":
    unittest.main()
