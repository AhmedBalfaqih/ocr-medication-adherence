import bcrypt from 'bcrypt';
import { prisma } from '@/lib/prisma';
import { clearSession, setSession } from '@/lib/session';
import { recordEvent } from '@/services/events';

// Figure 5 User.register() FR1 UC1: always a patient, made with its Patient row
export async function register(input) {
  const passwordHash = await bcrypt.hash(input.password, 12);
  try {
    await prisma.user.create({
      data: {
        name: input.name,
        email: input.email,
        passwordHash,
        role: 'PATIENT',
        patient: { create: {} },
      },
    });
    return true;
  } catch (error) {
    // P2002: the email column is unique, so this email is already taken
    if (error.code === 'P2002') return false;
    throw error;
  }
}

// Figure 5 User.login() FR2: sets the session cookie on the response when the details are right
export async function login(email, password, response) {
  const user = await prisma.user.findUnique({
    where: { email },
    select: { userId: true, role: true, status: true, passwordHash: true },
  });
  let passwordMatches = false;
  if (user) passwordMatches = await bcrypt.compare(password, user.passwordHash);

  // One answer for an unknown email, a wrong password and a suspended account
  if (!user || !passwordMatches || user.status !== 'ACTIVE') {
    await recordEvent('LOGIN_FAILED', 'A login failed.', user ? user.userId : null);
    return false;
  }
  await setSession(response, user);
  return true;
}

// Figure 5 User.logout() FR13: clears the cookie even when the session has already gone
export function logout(response) {
  clearSession(response);
}

// Figure 5 User.updateProfile() FR3: the name is on User, the health details on Patient
export async function updateProfile(userId, input) {
  const details = {};
  // A blank field clears the value; a field that was not sent stays as it is
  if (input.dateOfBirth !== undefined) {
    details.dateOfBirth = input.dateOfBirth ? new Date(input.dateOfBirth) : null;
  }
  if (input.conditions !== undefined) {
    details.conditions = input.conditions || null;
  }
  await prisma.user.update({
    where: { userId },
    data: { name: input.name, patient: { update: details } },
  });
}

// FR3 The account for the screens; an admin has no Patient row, so no health details
export async function readProfile(userId) {
  const user = await prisma.user.findUnique({
    where: { userId },
    select: {
      userId: true,
      name: true,
      email: true,
      role: true,
      status: true,
      patient: { select: { dateOfBirth: true, conditions: true } },
    },
  });
  const profile = {
    userId: user.userId,
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    dateOfBirth: null,
    conditions: null,
  };
  if (user.patient) {
    profile.dateOfBirth = user.patient.dateOfBirth;
    profile.conditions = user.patient.conditions;
  }
  return profile;
}
