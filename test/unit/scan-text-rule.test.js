import { expect, test } from 'vitest';
import { extractedText } from '@/lib/schemas/medicine';

// UC4 The scan screen checks the read text with the server's own rule before the review

test('the scan screen can reach the rule for the read text', () => {
  expect(extractedText.safeParse('VITAMEDOL\nTablets 500 mg').success).toBe(true);
});

test('a label with too much text fails the scan with a message that offers typing', () => {
  const result = extractedText.safeParse('A'.repeat(5001));
  expect(result.success).toBe(false);
  expect(result.error.issues[0].message).toBe(
    'This label has too much text. Please type the details instead.',
  );
});
