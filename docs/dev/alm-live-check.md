# ALM live run check — AOS-01

**2026-12-27 · Isolated candidate `a2f4e1be` · Pass for the live panel only**

Use a disposable copy of the ALM database, not the owner's profile. Open
the same new run in two narrow Chrome views (320 px light with reduced
motion and 380 px dark), with text at 115%. Keep an unsaved title and a
text selection in the first view. Do not refresh either view.

| Observation in UI check 253 | Passed | Remaining | Activity |
| --- | ---: | ---: | --- |
| First case running | 0 | 2 | ENV-02 |
| Second case running | 1 | 1 | MET-04 |
| Run finished | 2 | 0 | No indicator |

Check that the activity names the executing case, not just the latest
recorded result. Both views must reach the finished state, and the draft
and selection must survive. Verify that the activity signal and claims
clear after completion.

The isolated database gained one run and two direct results, with no
failures, blocked cases or reused results. Existing rows in the seven
checked ALM tables were unchanged. This check used local fixtures, not a
personal installation. It did not retest the four open synchronization
issues or change the overall NO GO decision.
