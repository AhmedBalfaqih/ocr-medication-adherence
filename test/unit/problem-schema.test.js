import { expect, test } from 'vitest';
import { PROBLEMS, problemReportInput } from '@/lib/schemas/problem';

const NO_PROBLEM = 'Please choose a problem.';

function firstIssue(result) {
  expect(result.success).toBe(false);
  const issue = result.error.issues[0];
  return { path: issue.path.join('.'), message: issue.message };
}

test('FR15 the three fixed choices and their words', () => {
  expect(PROBLEMS).toEqual({
    REMINDERS: 'Reminders are not arriving',
    SCREEN: 'A screen does not work',
    OTHER: 'Something else',
  });
});

test('each fixed choice is accepted, and typed text in other fields is left out', () => {
  for (const problem of Object.keys(PROBLEMS)) {
    const result = problemReportInput.safeParse({ problem, message: 'Typed text', userId: 3 });
    expect(result.success).toBe(true);
    expect(result.data).toEqual({ problem });
  }
});

test('anything but a fixed choice asks the patient to choose a problem', () => {
  const bodies = [
    {},
    { problem: '' },
    { problem: 'reminders' },
    { problem: 'Reminders are not arriving' },
    { problem: 'BILLING' },
    { problem: null },
    { problem: 1 },
    { problem: ['OTHER'] },
  ];
  for (const body of bodies) {
    expect(firstIssue(problemReportInput.safeParse(body))).toEqual({
      path: 'problem',
      message: NO_PROBLEM,
    });
  }
});

test('a body that is not an object gets the same message', () => {
  for (const body of [null, undefined, 'OTHER', ['OTHER'], 5]) {
    expect(firstIssue(problemReportInput.safeParse(body))).toEqual({
      path: '',
      message: NO_PROBLEM,
    });
  }
});
