'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { HugeiconsIcon } from '@hugeicons/react';
import { Alert02Icon } from '@hugeicons/core-free-icons';
import { Button } from '@/components/ui/button';
import { Progress, ProgressLabel, ProgressValue } from '@/components/ui/progress';
import { CameraCapture } from '@/features/ocr/camera-capture';
import { ImageUpload } from '@/features/ocr/image-upload';
import { loadMedicineNames } from '@/features/ocr/medicine-names';
import { extractText } from '@/features/ocr/ocr-scan';
import { parseLabel } from '@/features/ocr/parse-label';
import { ScanReview } from '@/features/ocr/scan-review';
import { api } from '@/lib/api';
import { extractedText } from '@/lib/schemas/medicine';

const EMPTY_MEDICINE = { name: '', dosage: '', notes: '' };
const LABEL_NOT_READ =
  "We couldn't read this label clearly. Try again with more light, or type the details.";

const HEADINGS = {
  choose: 'Scan a medicine label',
  camera: 'Take a photo of the label',
  reading: 'Reading the label',
  review: 'Check the details',
  manual: 'Type the details',
};

// FR6 FR7 FR8 UC4 Scan a label, check what was read, then save it as a medicine
export default function ScanLabelPage() {
  const router = useRouter();
  const [step, setStep] = useState('choose');
  // The color copy of the last photo, shown beside the form
  const [photo, setPhoto] = useState(null);
  const [progress, setProgress] = useState(0);
  // The reading that filled the form: its text and its photo go together on Confirm and save
  const [scan, setScan] = useState(null);
  const [formValues, setFormValues] = useState(EMPTY_MEDICINE);
  const [formKey, setFormKey] = useState(0);
  const [message, setMessage] = useState('');
  const [saved, setSaved] = useState(false);

  function openCamera() {
    setMessage('');
    setStep('camera');
  }

  function backToStart() {
    setMessage('');
    setStep('choose');
  }

  // UC4 the form keeps whatever is in it
  function typeInstead() {
    setMessage('');
    setStep('manual');
  }

  // UC4 a failed scan never blocks adding the medicine by hand
  function showManualEntry(text) {
    setMessage(text);
    setStep('manual');
  }

  // The reader reports a part from 0 to 1, and the bar shows a percent
  function showProgress(part) {
    setProgress(Math.round(part * 100));
  }

  // FR7 Read the photo in the browser; nothing goes to the server before Confirm and save (CIR5)
  async function readLabel(grayImage, colorPhoto) {
    setPhoto(colorPhoto);
    setMessage('');
    setProgress(0);
    setStep('reading');
    // The name list loads while the photo is read; without it the plain rules fill the form
    const namesLoading = loadMedicineNames();

    let text;
    try {
      const readText = await extractText(grayImage, showProgress);
      text = readText.trim();
    } catch {
      // Missing OCR files or a worker crash land here
      showManualEntry(LABEL_NOT_READ);
      return;
    }
    if (!text) {
      showManualEntry(LABEL_NOT_READ);
      return;
    }
    // UC4 The server's own rule, so a text it would refuse fails the scan here
    const textCheck = extractedText.safeParse(text);
    if (!textCheck.success) {
      showManualEntry(textCheck.error.issues[0].message);
      return;
    }

    const names = await namesLoading;
    const reading = parseLabel(text, names);
    setScan({ extractedText: text, photo: colorPhoto });
    setFormValues(reading);
    // A new reading starts the form again with the new details
    setFormKey((key) => key + 1);
    setStep('review');
  }

  // FR8 CIR5 §3.10.4 The press on Confirm and save sends the details, the text and the photo
  async function confirmScannedMedicine(values) {
    await api('/medicines', {
      method: 'POST',
      body: {
        ...values,
        confirmed: true,
        scan: { extractedText: scan.extractedText, photo: scan.photo },
      },
    });
    // The button stays off while the list loads, so a second press saves nothing
    setSaved(true);
    // UC3 the new medicine shows in the patient's list
    router.replace('/medicines');
  }

  // FR5 No scan filled the form, so the patient typed every detail
  async function saveTypedMedicine(values) {
    await api('/medicines', { method: 'POST', body: values });
    setSaved(true);
    router.replace('/medicines');
  }

  const showForm = step === 'review' || step === 'manual';
  // After a scan, the photo shown is the one saved with its details, even if a later scan failed
  const reviewPhoto = scan ? scan.photo : photo;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-heading text-2xl font-medium">{HEADINGS[step]}</h1>
      {message && (
        <p role="alert" className="flex items-start gap-2 text-base">
          <HugeiconsIcon icon={Alert02Icon} aria-hidden="true" className="mt-0.5 shrink-0" />
          {message}
        </p>
      )}

      {step === 'choose' && (
        <>
          <p>
            Take a clear photo of the box, not the strip of tablets, on the side with English
            writing. You will check the details before anything is saved. When you confirm them, a
            smaller copy of the photo is kept with the medicine.
          </p>
          <div className="flex flex-col gap-3">
            <Button size="lg" onClick={openCamera}>
              Take a photo
            </Button>
            <ImageUpload onImage={readLabel} />
            <Button variant="outline" size="lg" onClick={typeInstead}>
              Type it myself
            </Button>
          </div>
        </>
      )}

      {step === 'camera' && (
        <CameraCapture onCapture={readLabel} onCancel={backToStart} onTypeInstead={typeInstead} />
      )}

      {step === 'reading' && (
        <>
          <Progress value={progress}>
            <ProgressLabel>Reading the label…</ProgressLabel>
            <ProgressValue />
          </Progress>
          <p>This can take a little while. Please keep this page open.</p>
        </>
      )}

      {/* Hidden, not removed, while scanning again, so typed details are kept (UC4) */}
      <div hidden={!showForm}>
        {/* CIR5 details that came from a scan are only ever saved through Confirm and save */}
        <ScanReview
          key={formKey}
          photo={reviewPhoto}
          defaultValues={formValues}
          manual={scan === null}
          saved={saved}
          onSave={scan === null ? saveTypedMedicine : confirmScannedMedicine}
          onScanAgain={backToStart}
          onTypeInstead={step === 'review' ? typeInstead : null}
        />
      </div>
    </div>
  );
}
