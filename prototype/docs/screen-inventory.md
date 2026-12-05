# Screen inventory

28 URL routes, 33 rendered screens (lesson, review and practice share one session shell in three
configurations; results likewise). Every one is implemented and reachable in the prototype.

## Primary destinations

| Screen | Route | Purpose | Key states |
| --- | --- | --- | --- |
| Home | `/home` | One recommended next action | resume, offline, overdue, due, welcome-back, new words, weak words, complete |
| Learn | `/learn` | The guided A1–C1 path | level filter, locked/unlocked units |
| Review | `/review` | Queue status and start | nothing due, due, overdue, learning, forecast |
| Practice | `/practice` | Nine modes, no scheduling | scope, no weak words, recent sessions |
| Profile | `/profile` | Evidence-labelled progress + secondary nav | new learner, active, advanced |

## Curriculum

| Screen | Route | Purpose | Key states |
| --- | --- | --- | --- |
| Level | `/learn/:level` | Units of one level | in progress, complete, not started |
| Unit | `/learn/:level/:unit` | Lessons + word preview | lessons done, next lesson |
| Lesson overview | `/learn/:level/:unit/:lesson` | What is inside before starting | start, resume, completed |

## Session

| Screen | Route | Purpose | Key states |
| --- | --- | --- | --- |
| Lesson intro | `/session/lesson/:id` (intro step) | Present one word | meaning hidden, revealed |
| Lesson recall | same, choice/spell/cloze step | Retrieve the word | idle, correct, wrong, feedback |
| Review | `/session/review` | Rate a due word | hidden, revealed, rated, undone |
| Practice | `/session/practice/:mode` | Drill without consequence | nine mode layouts |
| Exit sheet | overlay | Leave or stay | leave, keep |
| Results | `/results/lesson|review|practice` | Measured outcome | lesson, review, practice variants |

## Dictionary

| Screen | Route | Purpose | Key states |
| --- | --- | --- | --- |
| Dictionary | `/dictionary` | Search 720 words | empty prompt, results, no match, recent searches |
| Word details | `/dictionary/:wordId` | Everything known about a word | new, learning, review, mastered, saved |

## Progress and lists

| Screen | Route | Purpose |
| --- | --- | --- |
| Statistics | `/statistics` | Activity, accuracy, retention with method notes |
| Vocabulary progress | `/progress` | Coverage by level, memory split |
| Achievements | `/achievements` | Earned and not-yet-earned milestones |
| Streak calendar | `/streak` | Days studied, current and longest streak |
| Saved words | `/saved` | Bookmarked words |
| Difficult words | `/difficult` | Ranked weak words with reasons |
| Mistake history | `/mistakes` | Every recorded miss with the chosen answer |

## Configuration

| Screen | Route | Purpose |
| --- | --- | --- |
| Settings | `/settings` | Grouped preferences; FSRS facts stated |
| Learning preferences | `/settings/learning` | Level, daily new words, review cap, effect preview |
| Pronunciation | `/settings/pronunciation` | Accent, rate, auto-speak, device voice list |
| Offline and installation | `/settings/offline` | What works offline, simulated offline, install note |
| Backup and restore | `/settings/backup` | Export, file/paste import, reset progress / reset all |
| About | `/about` | Version, curriculum source, licensing caution, privacy |

## Other

| Screen | Route | Purpose |
| --- | --- | --- |
| Onboarding | `/onboarding?step=1…5` | Welcome, level, goal, pronunciation, first lesson |
| Not found | any unknown | Route back to Home |
| Component gallery | `/gallery` | Prototype-only: every primitive and state |
| Reset | `/reset` | Prototype-only: clears the prototype record |

## Review aids inside screens

- Prototype tools sheet (app bar and rail): eleven scenarios, storage key, reset.
- Toast confirmations for bookmark/save/export.
- Word cards reusable in lessons, dictionary and gallery.

## Not built (deliberately)

- Placement test, account, sync, settings for FSRS parameters, social features, notifications.
- A separate "Decks" surface: the curriculum is fixed.
- A light theme or a theme switch.
