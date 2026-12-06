import { prisma } from '@/lib/prisma';
import { PROBLEMS } from '@/lib/schemas/problem';

// FR15 Save a system event; messages never hold patient data, emails or passwords
export async function recordEvent(type, message, userId = null) {
  try {
    await prisma.systemEvent.create({ data: { type, message, userId } });
  } catch (error) {
    // A lost event must never break the request; log only the error kind (DR5)
    console.error('Event not saved:', error.name);
  }
}

// FR15 A patient's report is one of the fixed choices, so it never holds typed text
export async function reportProblem(userId, problem) {
  // Unlike recordEvent, a failed save reaches the patient, who can send the report again
  await prisma.systemEvent.create({
    data: {
      type: 'PROBLEM_REPORTED',
      message: `A patient reported: ${PROBLEMS[problem]}.`,
      userId,
    },
  });
}
