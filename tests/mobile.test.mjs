import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compositionEdit } from '../web/src/client/composition.ts';
import { fieldAt, inputMode, keyboardShift } from '../web/src/client/field.ts';

test('a tap uses screen coordinates even when the video is downscaled', () => {
	const desk = { w: 960, h: 540 };
	const email = { type: 'email', rect: { x: 800, y: 200, w: 400, h: 64 } };
	const state = { fields: [email], focus: null, screen: { w: 1920, h: 1080 } };
	assert.equal(fieldAt(state, desk, 410, 120), email);
	assert.equal(fieldAt(state, desk, 600, 120), undefined);
	assert.equal(fieldAt(state, desk, 410, 132), undefined);
});

test('the focused field wins over overlapping fields and missing bounds are skipped', () => {
	const desk = { w: 1000, h: 1000 };
	const rect = { x: 20, y: 10, w: 100, h: 50 };
	const focus = { type: 'tel', rect };
	const state = { focus, fields: [{ type: 'text' }, { type: 'email', rect }] };
	assert.equal(fieldAt(state, desk, 40, 20), focus);
	assert.equal(fieldAt({ ...state, focus: null }, desk, 40, 20).type, 'email');
});

test('keyboard layout follows the field without reusing the previous layout', () => {
	assert.equal(inputMode({ type: 'tel' }), 'tel');
	assert.equal(inputMode({ type: 'email' }), 'email');
	assert.equal(inputMode({ type: 'number', inputMode: 'numeric' }), 'numeric');
	assert.equal(inputMode({ type: 'number' }), 'decimal');
	assert.equal(inputMode({ type: 'password', inputMode: 'email' }), 'text');
	assert.equal(inputMode(null), 'text');
});

test('keyboard pan accounts for a scrolled viewport and leaves visible fields alone', () => {
	assert.equal(keyboardShift(312, 744, 277, 232), 35);
	assert.equal(keyboardShift(312, 744, 550, 32), 0);
	assert.equal(keyboardShift(312, 744, 725, 32), -13);
	assert.equal(keyboardShift(237, 267, 100, 40), 132);
});

test('a composing word is sent incrementally without repeating its final commit', () => {
	assert.deepEqual(compositionEdit('q', 'qa'), { backspaces: 0, text: 'a' });
	assert.deepEqual(compositionEdit('qa', 'qa'), { backspaces: 0, text: '' });
	assert.deepEqual(compositionEdit('a🙂', 'a🙃'), {
		backspaces: 1,
		text: '🙃',
	});
	assert.deepEqual(compositionEdit('qa', ''), { backspaces: 2, text: '' });
});
