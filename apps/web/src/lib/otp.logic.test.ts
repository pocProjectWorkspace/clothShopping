import { describe, expect, it } from 'vitest';

import { OTP_LENGTH, applyOtpInput, maskPhone } from './otp.logic';

describe('applyOtpInput', () => {
  const empty = Array<string>(OTP_LENGTH).fill('');

  it('puts one typed digit in its box and moves focus to the next', () => {
    expect(applyOtpInput(empty, 0, '4')).toEqual({
      digits: ['4', '', '', '', '', ''],
      focus: 1,
    });
  });

  it('spreads an auto-filled or pasted code across the boxes from the current one', () => {
    expect(applyOtpInput(empty, 0, '123456')).toEqual({
      digits: ['1', '2', '3', '4', '5', '6'],
      focus: 5,
    });
    expect(applyOtpInput(empty, 2, '98')).toEqual({
      digits: ['', '', '9', '8', '', ''],
      focus: 4,
    });
  });

  it('ignores anything that is not a digit and keeps the box as it was', () => {
    expect(applyOtpInput(['1', '', '', '', '', ''], 1, 'a')).toEqual({
      digits: ['1', '', '', '', '', ''],
      focus: 1,
    });
  });

  it('clears a box on empty input and moves focus back', () => {
    expect(applyOtpInput(['1', '2', '', '', '', ''], 1, '')).toEqual({
      digits: ['1', '', '', '', '', ''],
      focus: 0,
    });
  });
});

describe('maskPhone', () => {
  it('keeps the dial code and the last two digits', () => {
    expect(maskPhone('+919940012345')).toBe('+91 •••••••• 45');
    expect(maskPhone('+971501234567')).toBe('+971 ••••••• 67');
  });
});
