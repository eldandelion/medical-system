# E2E API Test Suite

One-file, zero-dependency (Node ≥ 18, built-in `fetch`) end-to-end suite that
exercises the live test server over real HTTP: authentication, questionnaire
dispatch → answer → risk banding, student risk levels & psychometrics, the referral
lifecycle, doctor diagnosis propagation, an id-card uniqueness regression, a
concurrency smoke test, and notifications.

## Run

```bash
node e2e/run-e2e.mjs http://localhost:8080  # explicit, authorized test target only
```

For full-stack orchestration or browser UI role verification, see
`scripts/run-e2e-full-stack.sh` and `e2e/browser-role-crawl.cjs`.

Exit code `0` = no failures, `1` = at least one FAIL, `2` = runner crash.
Results are written to ignored local `e2e/report.json` and `e2e/report.md` on every run.
Reports omit response bodies, authentication tokens, account details and target URLs.
The suite uses only synthetic demo credentials defined in `DataInitializer.kt`;
never point it at production or accounts containing real health information.

## Coverage

| Scenario | What it proves |
|---|---|
| S1 auth & permissions | All five roles log in; wrong/unknown credentials rejected; teacher cannot write diagnoses (403); `/api/doctors` vs `/api/teachers` RBAC enforced; student `/api/students` is filtered to self only and reading another student returns 403/404 |
| S2 dispatch | Teacher dispatch reaches the student's scale list |
| S3 low risk | Draft save works; minimal answers submit COMPLETED; student retains `LOW` risk level in `/api/students/{id}` |
| S4 medium band | `ghq12 = 3` (zero risk factors) → student attains `MEDIUM` risk level in `/api/students/{id}` |
| S5 acute override | `phq9_9 = 1` with an otherwise zero score → student attains `HIGH` risk level in `/api/students/{id}` + `SUICIDAL_IDEATION` positive in `/api/students/{id}/psychometrics` |
| S6 referral lifecycle | Create → approve → trial admin queries `/api/doctors` and assigns doctor → schedule → student sees the referral and its step timeline |
| S7 diagnosis | Doctor writes SCID diagnosis (unrelated doctor gets 403); student's referral details and `/api/students/{id}/psychometrics` show it immediately; teacher blocked (in S1) |
| S8 id-card regression | Two students submitting the same `demo_id_card` both get 200 (previous production defect: unique-constraint 500) |
| S9 concurrency smoke | 8 parallel sessions (login + scale detail + draft) all succeed |
| S10 notifications | HC notification endpoint healthy after a high-risk submission (alert presence is a soft check) |

## Safety and re-runnability

- Never restarts containers, truncates, reseeds, or deletes anything; it only
  creates assignments/submissions/referrals/diagnoses for the dedicated
  student accounts `S2023006`–`S2023010`.
- Submissions are idempotent: re-submitting a completed scale returns
  `COMPLETED` without error, so the suite can run repeatedly.
- Referral steps that depend on server-side state the suite cannot guarantee
  (e.g. a hospital without a trial admin) are recorded as **SKIP** with the
  a generic prerequisite note, not as failures.

## Known caveats

- The suite assumes the seeded demo dataset (accounts above, hospital +
  trial admin + doctor). After a backend restart the seeder recreates it;
  the seeder is disabled by default; unless explicitly enabled with
  `SEED_DEMO_DATA=true` on a disposable demo database, the accounts may not
  exist and S1 will fail — that is a data problem, not a product bug.
- S6 selects `DOC-00001` from `/api/doctors` (falling back to the first listed
  doctor); if that doctor lacks a department profile the backend rejects
  assignment and the step is SKIPped with the reason.
