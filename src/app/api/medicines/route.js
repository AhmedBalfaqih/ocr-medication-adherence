import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth';
import { checkInput, readBody, route } from '@/lib/http';
import { medicineCreateSchema } from '@/lib/schemas/medicine';
import { listMedicines } from '@/services/medicine';
import { addMedicine, scanLabel } from '@/services/patient';

// FR4 Manage medicine records: list the patient's own medicines
export const GET = route(async (request) => {
  const user = await requireRole(request, 'PATIENT');
  return NextResponse.json(await listMedicines(user.userId));
});

// FR5 FR8 CIR5 DR3 Add a medicine typed by hand, or from a scan the patient confirmed
export const POST = route(async (request) => {
  const user = await requireRole(request, 'PATIENT');
  // A body with a scan gets the scan checks, anything else the typed checks
  const body = await readBody(request);
  const input = checkInput(body, medicineCreateSchema(body));

  if (input.scan) {
    await scanLabel(user.userId, input);
  } else {
    await addMedicine(user.userId, input);
  }
  return new NextResponse(null, { status: 201 });
});
