/**
 * GENERATED FILE — do not edit by hand.
 *
 * Regenerate with:
 *   node --import ./scripts/ts-resolve.mjs scripts/generate-fsrs7-golden.mjs
 *
 * These are the ratings, intervals, stability, fast stability, difficulty and due
 * timestamps the shipped FSRS-7 policy produced at the moment 5.1.0 began. Every
 * later package replays them, so a refactor that moves a due date fails here
 * rather than in front of a learner.
 *
 * Engine: 7.0.0 · model: FSRS-7 · library: ts-fsrs@6.0.1
 * Weights: s:b5bdeec7 · policy: pf207e78b
 * Generated: 2026-12-13T16:14:21.896Z
 * Cases: 15 · rated steps: 52
 */

export type GoldenRecordState = {
  readonly state: 'learning' | 'review' | 'relearning' | null;
  readonly stability: number;
  readonly stabilityFast: number;
  readonly difficulty: number;
  readonly scheduledDays: number;
  readonly dueAt: string | null;
  readonly lastReviewAt: string | null;
  readonly reps: number;
  readonly lapses: number;
};

export type GoldenStep = {
  readonly at: string;
  readonly rating: 1 | 2 | 3 | 4;
  readonly intervalDays: number;
  /** The event time the adapter recorded, which may differ from `at` on a skewed clock. */
  readonly eventAt: string;
  readonly expect: GoldenRecordState;
};

export type GoldenCase = {
  readonly name: string;
  readonly wordId: string;
  readonly introducedAt: string | null;
  readonly steps: readonly GoldenStep[];
  /** Present when this case also pins an exact rollback of its final rating. */
  readonly rollback?: {
    readonly expectsReturnTo: GoldenRecordState;
    readonly restored: GoldenRecordState;
  };
};

export const FSRS7_GOLDEN_META = {
  engine: "7.0.0",
  model: "FSRS-7",
  library: "ts-fsrs@6.0.1",
  weights: "s:b5bdeec7",
  policy: "pf207e78b",
  cases: 15,
  steps: 52,
} as const;

export const FSRS7_GOLDEN: readonly GoldenCase[] = [
  {
    "name": "new card, Again",
    "wordId": "en-a1-0001",
    "introducedAt": "2026-01-01T09:00:00.000Z",
    "steps": [
      {
        "at": "2026-01-01T09:00:00.000Z",
        "rating": 1,
        "intervalDays": 0.0006944444444444445,
        "eventAt": "2026-01-01T09:00:00.000Z",
        "expect": {
          "state": "learning",
          "stability": 0.1104,
          "stabilityFast": 0.08832,
          "difficulty": 6.1686,
          "scheduledDays": 0.0006944444444444445,
          "dueAt": "2026-01-01T09:01:00.000Z",
          "lastReviewAt": "2026-01-01T09:00:00.000Z",
          "reps": 1,
          "lapses": 0
        }
      }
    ]
  },
  {
    "name": "new card, Hard",
    "wordId": "en-a1-0001",
    "introducedAt": "2026-01-01T09:00:00.000Z",
    "steps": [
      {
        "at": "2026-01-01T09:00:00.000Z",
        "rating": 2,
        "intervalDays": 0.0038194444444444443,
        "eventAt": "2026-01-01T09:00:00.000Z",
        "expect": {
          "state": "learning",
          "stability": 2.2395,
          "stabilityFast": 1.7916,
          "difficulty": 5.26127831,
          "scheduledDays": 0.0038194444444444443,
          "dueAt": "2026-01-01T09:05:30.000Z",
          "lastReviewAt": "2026-01-01T09:00:00.000Z",
          "reps": 1,
          "lapses": 0
        }
      }
    ]
  },
  {
    "name": "new card, Good",
    "wordId": "en-a1-0001",
    "introducedAt": "2026-01-01T09:00:00.000Z",
    "steps": [
      {
        "at": "2026-01-01T09:00:00.000Z",
        "rating": 3,
        "intervalDays": 0.006944444444444444,
        "eventAt": "2026-01-01T09:00:00.000Z",
        "expect": {
          "state": "learning",
          "stability": 3.9221,
          "stabilityFast": 3.13768,
          "difficulty": 3.53072398,
          "scheduledDays": 0.006944444444444444,
          "dueAt": "2026-01-01T09:10:00.000Z",
          "lastReviewAt": "2026-01-01T09:00:00.000Z",
          "reps": 1,
          "lapses": 0
        }
      }
    ]
  },
  {
    "name": "new card, Easy",
    "wordId": "en-a1-0001",
    "introducedAt": "2026-01-01T09:00:00.000Z",
    "steps": [
      {
        "at": "2026-01-01T09:00:00.000Z",
        "rating": 4,
        "intervalDays": 54,
        "eventAt": "2026-01-01T09:00:00.000Z",
        "expect": {
          "state": "review",
          "stability": 11.7841,
          "stabilityFast": 9.42728,
          "difficulty": 1,
          "scheduledDays": 54,
          "dueAt": "2026-02-24T09:00:00.000Z",
          "lastReviewAt": "2026-01-01T09:00:00.000Z",
          "reps": 1,
          "lapses": 0
        }
      }
    ]
  },
  {
    "name": "two learning steps, then graduation",
    "wordId": "en-a1-0001",
    "introducedAt": "2026-01-01T09:00:00.000Z",
    "steps": [
      {
        "at": "2026-01-01T09:00:00.000Z",
        "rating": 3,
        "intervalDays": 0.006944444444444444,
        "eventAt": "2026-01-01T09:00:00.000Z",
        "expect": {
          "state": "learning",
          "stability": 3.9221,
          "stabilityFast": 3.13768,
          "difficulty": 3.53072398,
          "scheduledDays": 0.006944444444444444,
          "dueAt": "2026-01-01T09:10:00.000Z",
          "lastReviewAt": "2026-01-01T09:00:00.000Z",
          "reps": 1,
          "lapses": 0
        }
      },
      {
        "at": "2026-01-01T09:10:00.000Z",
        "rating": 3,
        "intervalDays": 12,
        "eventAt": "2026-01-01T09:10:00.000Z",
        "expect": {
          "state": "review",
          "stability": 5.69148946,
          "stabilityFast": 32.23815599,
          "difficulty": 3.49771674,
          "scheduledDays": 12,
          "dueAt": "2026-01-13T09:10:00.000Z",
          "lastReviewAt": "2026-01-01T09:10:00.000Z",
          "reps": 2,
          "lapses": 0
        }
      },
      {
        "at": "2026-01-02T09:00:00.000Z",
        "rating": 3,
        "intervalDays": 26,
        "eventAt": "2026-01-02T09:00:00.000Z",
        "expect": {
          "state": "review",
          "stability": 9.85145902,
          "stabilityFast": 197.05150269,
          "difficulty": 3.46503957,
          "scheduledDays": 26,
          "dueAt": "2026-01-28T09:00:00.000Z",
          "lastReviewAt": "2026-01-02T09:00:00.000Z",
          "reps": 3,
          "lapses": 0
        }
      },
      {
        "at": "2026-01-05T09:00:00.000Z",
        "rating": 4,
        "intervalDays": 88,
        "eventAt": "2026-01-05T09:00:00.000Z",
        "expect": {
          "state": "review",
          "stability": 16.19547357,
          "stabilityFast": 456.55724209,
          "difficulty": 1,
          "scheduledDays": 88,
          "dueAt": "2026-04-03T09:00:00.000Z",
          "lastReviewAt": "2026-01-05T09:00:00.000Z",
          "reps": 4,
          "lapses": 0
        }
      }
    ]
  },
  {
    "name": "learning Again resets the step",
    "wordId": "en-a1-0001",
    "introducedAt": "2026-01-01T09:00:00.000Z",
    "steps": [
      {
        "at": "2026-01-01T09:00:00.000Z",
        "rating": 3,
        "intervalDays": 0.006944444444444444,
        "eventAt": "2026-01-01T09:00:00.000Z",
        "expect": {
          "state": "learning",
          "stability": 3.9221,
          "stabilityFast": 3.13768,
          "difficulty": 3.53072398,
          "scheduledDays": 0.006944444444444444,
          "dueAt": "2026-01-01T09:10:00.000Z",
          "lastReviewAt": "2026-01-01T09:00:00.000Z",
          "reps": 1,
          "lapses": 0
        }
      },
      {
        "at": "2026-01-01T09:10:00.000Z",
        "rating": 3,
        "intervalDays": 12,
        "eventAt": "2026-01-01T09:10:00.000Z",
        "expect": {
          "state": "review",
          "stability": 5.69148946,
          "stabilityFast": 32.23815599,
          "difficulty": 3.49771674,
          "scheduledDays": 12,
          "dueAt": "2026-01-13T09:10:00.000Z",
          "lastReviewAt": "2026-01-01T09:10:00.000Z",
          "reps": 2,
          "lapses": 0
        }
      },
      {
        "at": "2026-01-01T09:20:00.000Z",
        "rating": 1,
        "intervalDays": 0.006944444444444444,
        "eventAt": "2026-01-01T09:20:00.000Z",
        "expect": {
          "state": "relearning",
          "stability": 1.50460647,
          "stabilityFast": 0.22203256,
          "difficulty": 9.21336866,
          "scheduledDays": 0.006944444444444444,
          "dueAt": "2026-01-01T09:30:00.000Z",
          "lastReviewAt": "2026-01-01T09:20:00.000Z",
          "reps": 3,
          "lapses": 1
        }
      },
      {
        "at": "2026-01-01T09:30:00.000Z",
        "rating": 3,
        "intervalDays": 1,
        "eventAt": "2026-01-01T09:30:00.000Z",
        "expect": {
          "state": "review",
          "stability": 2.32826759,
          "stabilityFast": 8.05481359,
          "difficulty": 9.12353498,
          "scheduledDays": 1,
          "dueAt": "2026-01-02T09:30:00.000Z",
          "lastReviewAt": "2026-01-01T09:30:00.000Z",
          "reps": 4,
          "lapses": 1
        }
      }
    ]
  },
  {
    "name": "review card through five ratings",
    "wordId": "en-a1-0001",
    "introducedAt": "2026-01-01T09:00:00.000Z",
    "steps": [
      {
        "at": "2026-01-01T09:00:00.000Z",
        "rating": 3,
        "intervalDays": 0.006944444444444444,
        "eventAt": "2026-01-01T09:00:00.000Z",
        "expect": {
          "state": "learning",
          "stability": 3.9221,
          "stabilityFast": 3.13768,
          "difficulty": 3.53072398,
          "scheduledDays": 0.006944444444444444,
          "dueAt": "2026-01-01T09:10:00.000Z",
          "lastReviewAt": "2026-01-01T09:00:00.000Z",
          "reps": 1,
          "lapses": 0
        }
      },
      {
        "at": "2026-01-01T09:10:00.000Z",
        "rating": 3,
        "intervalDays": 12,
        "eventAt": "2026-01-01T09:10:00.000Z",
        "expect": {
          "state": "review",
          "stability": 5.69148946,
          "stabilityFast": 32.23815599,
          "difficulty": 3.49771674,
          "scheduledDays": 12,
          "dueAt": "2026-01-13T09:10:00.000Z",
          "lastReviewAt": "2026-01-01T09:10:00.000Z",
          "reps": 2,
          "lapses": 0
        }
      },
      {
        "at": "2026-01-02T09:00:00.000Z",
        "rating": 3,
        "intervalDays": 26,
        "eventAt": "2026-01-02T09:00:00.000Z",
        "expect": {
          "state": "review",
          "stability": 9.85145902,
          "stabilityFast": 197.05150269,
          "difficulty": 3.46503957,
          "scheduledDays": 26,
          "dueAt": "2026-01-28T09:00:00.000Z",
          "lastReviewAt": "2026-01-02T09:00:00.000Z",
          "reps": 3,
          "lapses": 0
        }
      },
      {
        "at": "2026-01-08T09:00:00.000Z",
        "rating": 3,
        "intervalDays": 54,
        "eventAt": "2026-01-08T09:00:00.000Z",
        "expect": {
          "state": "review",
          "stability": 18.69320359,
          "stabilityFast": 493.88056422,
          "difficulty": 3.43268918,
          "scheduledDays": 54,
          "dueAt": "2026-03-03T09:00:00.000Z",
          "lastReviewAt": "2026-01-08T09:00:00.000Z",
          "reps": 4,
          "lapses": 0
        }
      },
      {
        "at": "2026-01-31T09:00:00.000Z",
        "rating": 4,
        "intervalDays": 237,
        "eventAt": "2026-01-31T09:00:00.000Z",
        "expect": {
          "state": "review",
          "stability": 40.07606526,
          "stabilityFast": 986.52320131,
          "difficulty": 1,
          "scheduledDays": 237,
          "dueAt": "2026-09-25T09:00:00.000Z",
          "lastReviewAt": "2026-01-31T09:00:00.000Z",
          "reps": 5,
          "lapses": 0
        }
      }
    ],
    "rollback": {
      "expectsReturnTo": {
        "state": "review",
        "stability": 18.69320359,
        "stabilityFast": 493.88056422,
        "difficulty": 3.43268918,
        "scheduledDays": 54,
        "dueAt": "2026-03-03T09:00:00.000Z",
        "lastReviewAt": "2026-01-08T09:00:00.000Z",
        "reps": 4,
        "lapses": 0
      },
      "restored": {
        "state": "review",
        "stability": 18.69320359,
        "stabilityFast": 493.88056422,
        "difficulty": 3.43268918,
        "scheduledDays": 54,
        "dueAt": "2026-03-03T09:00:00.000Z",
        "lastReviewAt": "2026-01-08T09:00:00.000Z",
        "reps": 4,
        "lapses": 0
      }
    }
  },
  {
    "name": "review Hard then Easy",
    "wordId": "en-a1-0001",
    "introducedAt": "2026-01-01T09:00:00.000Z",
    "steps": [
      {
        "at": "2026-01-01T09:00:00.000Z",
        "rating": 3,
        "intervalDays": 0.006944444444444444,
        "eventAt": "2026-01-01T09:00:00.000Z",
        "expect": {
          "state": "learning",
          "stability": 3.9221,
          "stabilityFast": 3.13768,
          "difficulty": 3.53072398,
          "scheduledDays": 0.006944444444444444,
          "dueAt": "2026-01-01T09:10:00.000Z",
          "lastReviewAt": "2026-01-01T09:00:00.000Z",
          "reps": 1,
          "lapses": 0
        }
      },
      {
        "at": "2026-01-01T09:10:00.000Z",
        "rating": 3,
        "intervalDays": 12,
        "eventAt": "2026-01-01T09:10:00.000Z",
        "expect": {
          "state": "review",
          "stability": 5.69148946,
          "stabilityFast": 32.23815599,
          "difficulty": 3.49771674,
          "scheduledDays": 12,
          "dueAt": "2026-01-13T09:10:00.000Z",
          "lastReviewAt": "2026-01-01T09:10:00.000Z",
          "reps": 2,
          "lapses": 0
        }
      },
      {
        "at": "2026-01-02T09:00:00.000Z",
        "rating": 3,
        "intervalDays": 26,
        "eventAt": "2026-01-02T09:00:00.000Z",
        "expect": {
          "state": "review",
          "stability": 9.85145902,
          "stabilityFast": 197.05150269,
          "difficulty": 3.46503957,
          "scheduledDays": 26,
          "dueAt": "2026-01-28T09:00:00.000Z",
          "lastReviewAt": "2026-01-02T09:00:00.000Z",
          "reps": 3,
          "lapses": 0
        }
      },
      {
        "at": "2026-01-04T09:00:00.000Z",
        "rating": 2,
        "intervalDays": 17,
        "eventAt": "2026-01-04T09:00:00.000Z",
        "expect": {
          "state": "review",
          "stability": 13.25631994,
          "stabilityFast": 324.76321322,
          "difficulty": 6.07854435,
          "scheduledDays": 17,
          "dueAt": "2026-01-21T09:00:00.000Z",
          "lastReviewAt": "2026-01-04T09:00:00.000Z",
          "reps": 4,
          "lapses": 0
        }
      },
      {
        "at": "2026-01-11T09:00:00.000Z",
        "rating": 4,
        "intervalDays": 53,
        "eventAt": "2026-01-11T09:00:00.000Z",
        "expect": {
          "state": "review",
          "stability": 23.34421187,
          "stabilityFast": 547.78628019,
          "difficulty": 4.43235171,
          "scheduledDays": 53,
          "dueAt": "2026-03-05T09:00:00.000Z",
          "lastReviewAt": "2026-01-11T09:00:00.000Z",
          "reps": 5,
          "lapses": 0
        }
      }
    ]
  },
  {
    "name": "review lapse, relearning step, graduation",
    "wordId": "en-a1-0001",
    "introducedAt": "2026-01-01T09:00:00.000Z",
    "steps": [
      {
        "at": "2026-01-01T09:00:00.000Z",
        "rating": 3,
        "intervalDays": 0.006944444444444444,
        "eventAt": "2026-01-01T09:00:00.000Z",
        "expect": {
          "state": "learning",
          "stability": 3.9221,
          "stabilityFast": 3.13768,
          "difficulty": 3.53072398,
          "scheduledDays": 0.006944444444444444,
          "dueAt": "2026-01-01T09:10:00.000Z",
          "lastReviewAt": "2026-01-01T09:00:00.000Z",
          "reps": 1,
          "lapses": 0
        }
      },
      {
        "at": "2026-01-01T09:10:00.000Z",
        "rating": 3,
        "intervalDays": 12,
        "eventAt": "2026-01-01T09:10:00.000Z",
        "expect": {
          "state": "review",
          "stability": 5.69148946,
          "stabilityFast": 32.23815599,
          "difficulty": 3.49771674,
          "scheduledDays": 12,
          "dueAt": "2026-01-13T09:10:00.000Z",
          "lastReviewAt": "2026-01-01T09:10:00.000Z",
          "reps": 2,
          "lapses": 0
        }
      },
      {
        "at": "2026-01-02T09:00:00.000Z",
        "rating": 3,
        "intervalDays": 26,
        "eventAt": "2026-01-02T09:00:00.000Z",
        "expect": {
          "state": "review",
          "stability": 9.85145902,
          "stabilityFast": 197.05150269,
          "difficulty": 3.46503957,
          "scheduledDays": 26,
          "dueAt": "2026-01-28T09:00:00.000Z",
          "lastReviewAt": "2026-01-02T09:00:00.000Z",
          "reps": 3,
          "lapses": 0
        }
      },
      {
        "at": "2026-01-06T09:00:00.000Z",
        "rating": 1,
        "intervalDays": 0.006944444444444444,
        "eventAt": "2026-01-06T09:00:00.000Z",
        "expect": {
          "state": "relearning",
          "stability": 2.31231686,
          "stabilityFast": 0.78243962,
          "difficulty": 9.02892599,
          "scheduledDays": 0.006944444444444444,
          "dueAt": "2026-01-06T09:10:00.000Z",
          "lastReviewAt": "2026-01-06T09:00:00.000Z",
          "reps": 4,
          "lapses": 1
        }
      },
      {
        "at": "2026-01-06T09:10:00.000Z",
        "rating": 3,
        "intervalDays": 1,
        "eventAt": "2026-01-06T09:10:00.000Z",
        "expect": {
          "state": "review",
          "stability": 3.23554247,
          "stabilityFast": 9.52212874,
          "difficulty": 8.94093673,
          "scheduledDays": 1,
          "dueAt": "2026-01-07T09:10:00.000Z",
          "lastReviewAt": "2026-01-06T09:10:00.000Z",
          "reps": 5,
          "lapses": 1
        }
      },
      {
        "at": "2026-01-07T09:00:00.000Z",
        "rating": 3,
        "intervalDays": 2,
        "eventAt": "2026-01-07T09:00:00.000Z",
        "expect": {
          "state": "review",
          "stability": 5.40433485,
          "stabilityFast": 51.1866615,
          "difficulty": 8.85382736,
          "scheduledDays": 2,
          "dueAt": "2026-01-09T09:00:00.000Z",
          "lastReviewAt": "2026-01-07T09:00:00.000Z",
          "reps": 6,
          "lapses": 1
        }
      }
    ],
    "rollback": {
      "expectsReturnTo": {
        "state": "review",
        "stability": 3.23554247,
        "stabilityFast": 9.52212874,
        "difficulty": 8.94093673,
        "scheduledDays": 1,
        "dueAt": "2026-01-07T09:10:00.000Z",
        "lastReviewAt": "2026-01-06T09:10:00.000Z",
        "reps": 5,
        "lapses": 1
      },
      "restored": {
        "state": "review",
        "stability": 3.23554247,
        "stabilityFast": 9.52212874,
        "difficulty": 8.94093673,
        "scheduledDays": 1,
        "dueAt": "2026-01-07T09:10:00.000Z",
        "lastReviewAt": "2026-01-06T09:10:00.000Z",
        "reps": 5,
        "lapses": 1
      }
    }
  },
  {
    "name": "overdue review after thirty-one days",
    "wordId": "en-a1-0001",
    "introducedAt": "2026-01-01T09:00:00.000Z",
    "steps": [
      {
        "at": "2026-01-01T09:00:00.000Z",
        "rating": 3,
        "intervalDays": 0.006944444444444444,
        "eventAt": "2026-01-01T09:00:00.000Z",
        "expect": {
          "state": "learning",
          "stability": 3.9221,
          "stabilityFast": 3.13768,
          "difficulty": 3.53072398,
          "scheduledDays": 0.006944444444444444,
          "dueAt": "2026-01-01T09:10:00.000Z",
          "lastReviewAt": "2026-01-01T09:00:00.000Z",
          "reps": 1,
          "lapses": 0
        }
      },
      {
        "at": "2026-01-01T09:10:00.000Z",
        "rating": 3,
        "intervalDays": 12,
        "eventAt": "2026-01-01T09:10:00.000Z",
        "expect": {
          "state": "review",
          "stability": 5.69148946,
          "stabilityFast": 32.23815599,
          "difficulty": 3.49771674,
          "scheduledDays": 12,
          "dueAt": "2026-01-13T09:10:00.000Z",
          "lastReviewAt": "2026-01-01T09:10:00.000Z",
          "reps": 2,
          "lapses": 0
        }
      },
      {
        "at": "2026-01-02T09:00:00.000Z",
        "rating": 3,
        "intervalDays": 26,
        "eventAt": "2026-01-02T09:00:00.000Z",
        "expect": {
          "state": "review",
          "stability": 9.85145902,
          "stabilityFast": 197.05150269,
          "difficulty": 3.46503957,
          "scheduledDays": 26,
          "dueAt": "2026-01-28T09:00:00.000Z",
          "lastReviewAt": "2026-01-02T09:00:00.000Z",
          "reps": 3,
          "lapses": 0
        }
      },
      {
        "at": "2026-02-01T09:00:00.000Z",
        "rating": 3,
        "intervalDays": 94,
        "eventAt": "2026-02-01T09:00:00.000Z",
        "expect": {
          "state": "review",
          "stability": 29.95109085,
          "stabilityFast": 644.26023015,
          "difficulty": 3.43268918,
          "scheduledDays": 94,
          "dueAt": "2026-05-06T09:00:00.000Z",
          "lastReviewAt": "2026-02-01T09:00:00.000Z",
          "reps": 4,
          "lapses": 0
        }
      }
    ]
  },
  {
    "name": "same instant rated twice",
    "wordId": "en-a1-0001",
    "introducedAt": "2026-01-01T09:00:00.000Z",
    "steps": [
      {
        "at": "2026-01-01T09:00:00.000Z",
        "rating": 3,
        "intervalDays": 0.006944444444444444,
        "eventAt": "2026-01-01T09:00:00.000Z",
        "expect": {
          "state": "learning",
          "stability": 3.9221,
          "stabilityFast": 3.13768,
          "difficulty": 3.53072398,
          "scheduledDays": 0.006944444444444444,
          "dueAt": "2026-01-01T09:10:00.000Z",
          "lastReviewAt": "2026-01-01T09:00:00.000Z",
          "reps": 1,
          "lapses": 0
        }
      },
      {
        "at": "2026-01-01T09:00:00.000Z",
        "rating": 3,
        "intervalDays": 6,
        "eventAt": "2026-01-01T09:00:00.000Z",
        "expect": {
          "state": "review",
          "stability": 3.92275425,
          "stabilityFast": 3.13768,
          "difficulty": 3.49771674,
          "scheduledDays": 6,
          "dueAt": "2026-01-07T09:00:00.000Z",
          "lastReviewAt": "2026-01-01T09:00:00.000Z",
          "reps": 2,
          "lapses": 0
        }
      }
    ]
  },
  {
    "name": "early review, one hour after graduation",
    "wordId": "en-a1-0001",
    "introducedAt": "2026-01-01T09:00:00.000Z",
    "steps": [
      {
        "at": "2026-01-01T09:00:00.000Z",
        "rating": 3,
        "intervalDays": 0.006944444444444444,
        "eventAt": "2026-01-01T09:00:00.000Z",
        "expect": {
          "state": "learning",
          "stability": 3.9221,
          "stabilityFast": 3.13768,
          "difficulty": 3.53072398,
          "scheduledDays": 0.006944444444444444,
          "dueAt": "2026-01-01T09:10:00.000Z",
          "lastReviewAt": "2026-01-01T09:00:00.000Z",
          "reps": 1,
          "lapses": 0
        }
      },
      {
        "at": "2026-01-01T09:10:00.000Z",
        "rating": 3,
        "intervalDays": 12,
        "eventAt": "2026-01-01T09:10:00.000Z",
        "expect": {
          "state": "review",
          "stability": 5.69148946,
          "stabilityFast": 32.23815599,
          "difficulty": 3.49771674,
          "scheduledDays": 12,
          "dueAt": "2026-01-13T09:10:00.000Z",
          "lastReviewAt": "2026-01-01T09:10:00.000Z",
          "reps": 2,
          "lapses": 0
        }
      },
      {
        "at": "2026-01-02T09:00:00.000Z",
        "rating": 3,
        "intervalDays": 26,
        "eventAt": "2026-01-02T09:00:00.000Z",
        "expect": {
          "state": "review",
          "stability": 9.85145902,
          "stabilityFast": 197.05150269,
          "difficulty": 3.46503957,
          "scheduledDays": 26,
          "dueAt": "2026-01-28T09:00:00.000Z",
          "lastReviewAt": "2026-01-02T09:00:00.000Z",
          "reps": 3,
          "lapses": 0
        }
      },
      {
        "at": "2026-01-02T10:00:00.000Z",
        "rating": 3,
        "intervalDays": 28,
        "eventAt": "2026-01-02T10:00:00.000Z",
        "expect": {
          "state": "review",
          "stability": 10.85046871,
          "stabilityFast": 221.28348921,
          "difficulty": 3.43268918,
          "scheduledDays": 28,
          "dueAt": "2026-01-30T10:00:00.000Z",
          "lastReviewAt": "2026-01-02T10:00:00.000Z",
          "reps": 4,
          "lapses": 0
        }
      }
    ]
  },
  {
    "name": "long run, twelve ratings",
    "wordId": "en-a1-0001",
    "introducedAt": "2026-01-01T09:00:00.000Z",
    "steps": [
      {
        "at": "2026-01-01T09:00:00.000Z",
        "rating": 3,
        "intervalDays": 0.006944444444444444,
        "eventAt": "2026-01-01T09:00:00.000Z",
        "expect": {
          "state": "learning",
          "stability": 3.9221,
          "stabilityFast": 3.13768,
          "difficulty": 3.53072398,
          "scheduledDays": 0.006944444444444444,
          "dueAt": "2026-01-01T09:10:00.000Z",
          "lastReviewAt": "2026-01-01T09:00:00.000Z",
          "reps": 1,
          "lapses": 0
        }
      },
      {
        "at": "2026-01-01T09:10:00.000Z",
        "rating": 3,
        "intervalDays": 12,
        "eventAt": "2026-01-01T09:10:00.000Z",
        "expect": {
          "state": "review",
          "stability": 5.69148946,
          "stabilityFast": 32.23815599,
          "difficulty": 3.49771674,
          "scheduledDays": 12,
          "dueAt": "2026-01-13T09:10:00.000Z",
          "lastReviewAt": "2026-01-01T09:10:00.000Z",
          "reps": 2,
          "lapses": 0
        }
      },
      {
        "at": "2026-01-02T09:00:00.000Z",
        "rating": 3,
        "intervalDays": 26,
        "eventAt": "2026-01-02T09:00:00.000Z",
        "expect": {
          "state": "review",
          "stability": 9.85145902,
          "stabilityFast": 197.05150269,
          "difficulty": 3.46503957,
          "scheduledDays": 26,
          "dueAt": "2026-01-28T09:00:00.000Z",
          "lastReviewAt": "2026-01-02T09:00:00.000Z",
          "reps": 3,
          "lapses": 0
        }
      },
      {
        "at": "2026-01-04T09:00:00.000Z",
        "rating": 3,
        "intervalDays": 42,
        "eventAt": "2026-01-04T09:00:00.000Z",
        "expect": {
          "state": "review",
          "stability": 15.17321726,
          "stabilityFast": 404.30841689,
          "difficulty": 3.43268918,
          "scheduledDays": 42,
          "dueAt": "2026-02-15T09:00:00.000Z",
          "lastReviewAt": "2026-01-04T09:00:00.000Z",
          "reps": 4,
          "lapses": 0
        }
      },
      {
        "at": "2026-01-09T09:00:00.000Z",
        "rating": 3,
        "intervalDays": 72,
        "eventAt": "2026-01-09T09:00:00.000Z",
        "expect": {
          "state": "review",
          "stability": 23.8263783,
          "stabilityFast": 685.78037673,
          "difficulty": 3.40066229,
          "scheduledDays": 72,
          "dueAt": "2026-03-22T09:00:00.000Z",
          "lastReviewAt": "2026-01-09T09:00:00.000Z",
          "reps": 5,
          "lapses": 0
        }
      },
      {
        "at": "2026-01-21T09:00:00.000Z",
        "rating": 2,
        "intervalDays": 56,
        "eventAt": "2026-01-21T09:00:00.000Z",
        "expect": {
          "state": "review",
          "stability": 33.61711623,
          "stabilityFast": 918.22414701,
          "difficulty": 6.04087572,
          "scheduledDays": 56,
          "dueAt": "2026-03-18T09:00:00.000Z",
          "lastReviewAt": "2026-01-21T09:00:00.000Z",
          "reps": 6,
          "lapses": 0
        }
      },
      {
        "at": "2026-02-15T09:00:00.000Z",
        "rating": 3,
        "intervalDays": 105,
        "eventAt": "2026-02-15T09:00:00.000Z",
        "expect": {
          "state": "review",
          "stability": 59.83916139,
          "stabilityFast": 1229.4197193,
          "difficulty": 5.98276696,
          "scheduledDays": 105,
          "dueAt": "2026-05-31T09:00:00.000Z",
          "lastReviewAt": "2026-02-15T09:00:00.000Z",
          "reps": 7,
          "lapses": 0
        }
      },
      {
        "at": "2026-04-01T09:00:00.000Z",
        "rating": 3,
        "intervalDays": 196,
        "eventAt": "2026-04-01T09:00:00.000Z",
        "expect": {
          "state": "review",
          "stability": 104.1403528,
          "stabilityFast": 1607.20143918,
          "difficulty": 5.92523929,
          "scheduledDays": 196,
          "dueAt": "2026-10-14T09:00:00.000Z",
          "lastReviewAt": "2026-04-01T09:00:00.000Z",
          "reps": 8,
          "lapses": 0
        }
      },
      {
        "at": "2026-06-30T09:00:00.000Z",
        "rating": 4,
        "intervalDays": 523,
        "eventAt": "2026-06-30T09:00:00.000Z",
        "expect": {
          "state": "review",
          "stability": 184.63749084,
          "stabilityFast": 2117.0271096,
          "difficulty": 4.21851001,
          "scheduledDays": 523,
          "dueAt": "2027-12-05T09:00:00.000Z",
          "lastReviewAt": "2026-06-30T09:00:00.000Z",
          "reps": 9,
          "lapses": 0
        }
      },
      {
        "at": "2027-01-01T09:00:00.000Z",
        "rating": 3,
        "intervalDays": 1046,
        "eventAt": "2027-01-01T09:00:00.000Z",
        "expect": {
          "state": "review",
          "stability": 337.33080149,
          "stabilityFast": 2885.65442772,
          "difficulty": 4.17862491,
          "scheduledDays": 1046,
          "dueAt": "2029-11-12T09:00:00.000Z",
          "lastReviewAt": "2027-01-01T09:00:00.000Z",
          "reps": 10,
          "lapses": 0
        }
      },
      {
        "at": "2027-05-16T09:00:00.000Z",
        "rating": 3,
        "intervalDays": 1474,
        "eventAt": "2027-05-16T09:00:00.000Z",
        "expect": {
          "state": "review",
          "stability": 474.69996512,
          "stabilityFast": 3612.06954035,
          "difficulty": 4.13913866,
          "scheduledDays": 1474,
          "dueAt": "2031-05-29T09:00:00.000Z",
          "lastReviewAt": "2027-05-16T09:00:00.000Z",
          "reps": 11,
          "lapses": 0
        }
      },
      {
        "at": "2027-12-02T09:00:00.000Z",
        "rating": 1,
        "intervalDays": 0.006944444444444444,
        "eventAt": "2027-12-02T09:00:00.000Z",
        "expect": {
          "state": "relearning",
          "stability": 28.26047114,
          "stabilityFast": 1.58789103,
          "difficulty": 9.19500322,
          "scheduledDays": 0.006944444444444444,
          "dueAt": "2027-12-02T09:10:00.000Z",
          "lastReviewAt": "2027-12-02T09:00:00.000Z",
          "reps": 12,
          "lapses": 1
        }
      }
    ]
  },
  {
    "name": "introduced card, first rating",
    "wordId": "en-a1-0001",
    "introducedAt": "2026-01-01T07:00:00.000Z",
    "steps": [
      {
        "at": "2026-01-01T11:00:00.000Z",
        "rating": 3,
        "intervalDays": 0.006944444444444444,
        "eventAt": "2026-01-01T11:00:00.000Z",
        "expect": {
          "state": "learning",
          "stability": 3.9221,
          "stabilityFast": 3.13768,
          "difficulty": 3.53072398,
          "scheduledDays": 0.006944444444444444,
          "dueAt": "2026-01-01T11:10:00.000Z",
          "lastReviewAt": "2026-01-01T11:00:00.000Z",
          "reps": 1,
          "lapses": 0
        }
      }
    ]
  },
  {
    "name": "introduced card, first rating is Again",
    "wordId": "en-a1-0001",
    "introducedAt": "2026-01-01T07:00:00.000Z",
    "steps": [
      {
        "at": "2026-01-01T11:00:00.000Z",
        "rating": 1,
        "intervalDays": 0.0006944444444444445,
        "eventAt": "2026-01-01T11:00:00.000Z",
        "expect": {
          "state": "learning",
          "stability": 0.1104,
          "stabilityFast": 0.08832,
          "difficulty": 6.1686,
          "scheduledDays": 0.0006944444444444445,
          "dueAt": "2026-01-01T11:01:00.000Z",
          "lastReviewAt": "2026-01-01T11:00:00.000Z",
          "reps": 1,
          "lapses": 0
        }
      }
    ]
  }
];
