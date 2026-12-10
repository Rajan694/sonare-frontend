import React from 'react';
import { TextInput } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { Text } from '../src/components/ui/Text';
import { Field } from '../src/components/ui/Field';
import { Button } from '../src/components/ui/Button';
import { Chip } from '../src/components/ui/Chip';

const input = (view: ReturnType<typeof render>) =>
  view.UNSAFE_getByType(TextInput as never) as unknown as {
    props: Record<string, unknown>;
  };

describe('large fonts + forms (Phase 4c)', () => {
  it('MOB-P4-007 Text caps the font scale by default and honours an explicit multiplier', () => {
    const capped = render(<Text>Body</Text>);
    expect(capped.getByText('Body').props.maxFontSizeMultiplier).toBe(1.35);
    const explicit = render(<Text maxFontSizeMultiplier={2}>Big</Text>);
    expect(explicit.getByText('Big').props.maxFontSizeMultiplier).toBe(2);
  });

  it('MOB-P4-008 password field toggles visibility with a labelled eye button', () => {
    const view = render(<Field secureTextEntry placeholder="Password" accessibilityLabel="Password" />);
    expect(input(view).props.secureTextEntry).toBe(true);
    expect(view.getByTestId('icon-eye')).toBeTruthy();

    fireEvent.press(view.getByLabelText('Show password'));
    expect(input(view).props.secureTextEntry).toBe(false);
    expect(view.getByTestId('icon-eye-off')).toBeTruthy();

    fireEvent.press(view.getByLabelText('Hide password'));
    expect(input(view).props.secureTextEntry).toBe(true);
    expect(view.getByTestId('icon-eye')).toBeTruthy();
  });

  it('MOB-P4-009 plain field shows no password toggle and still clears', () => {
    const onClear = jest.fn();
    const view = render(
      <Field placeholder="Search" value="x" clearButton onClear={onClear} accessibilityLabel="Search" />,
    );
    expect(view.queryByLabelText('Show password')).toBeNull();
    fireEvent.press(view.getByLabelText('Clear search'));
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it('MOB-P4-010 focused field gets the accent border; blur restores it', () => {
    const view = render(<Field placeholder="Email" accessibilityLabel="Email" />);
    // The pill is the root view; its className carries the border token.
    const root = view.toJSON() as unknown as { props: { className: string } };
    expect(root.props.className).toContain('border-ln2');
    fireEvent(input(view) as never, 'focus');
    const focusedRoot = view.toJSON() as unknown as { props: { className: string } };
    expect(focusedRoot.props.className).toContain('border-acc');
    fireEvent(input(view) as never, 'blur');
    const blurredRoot = view.toJSON() as unknown as { props: { className: string } };
    expect(blurredRoot.props.className).toContain('border-ln2');
  });

  it('MOB-P4-011 returnKeyType / onSubmitEditing pass through', () => {
    const ref = React.createRef<React.ComponentRef<typeof TextInput>>();
    const onSubmit = jest.fn();
    const view = render(
      <Field ref={ref} placeholder="Code" returnKeyType="next" onSubmitEditing={onSubmit} accessibilityLabel="Code" />,
    );
    expect(input(view).props.returnKeyType).toBe('next');
    fireEvent(input(view) as never, 'submitEditing', { nativeEvent: { text: '123456' } });
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  const pressable = (view: ReturnType<typeof render>) =>
    view.UNSAFE_getByType('Pressable' as never) as unknown as { props: Record<string, unknown> };

  it('MOB-P4-012 disabled Button reports accessibilityState.disabled; enabled does not', () => {
    const enabled = render(<Button onPress={() => {}}>Go</Button>);
    expect(pressable(enabled).props.accessibilityState).toBeUndefined();
    const disabled = render(
      <Button onPress={() => {}} disabled>
        Stop
      </Button>,
    );
    expect(pressable(disabled).props.accessibilityState).toEqual({ disabled: true });
  });

  it('MOB-P4-013 small Button reaches 48 dp with hitSlop; Chip heights are minimums', () => {
    const small = render(
      <Button size="sm" onPress={() => {}}>
        Tiny
      </Button>,
    );
    expect(pressable(small).props.hitSlop).toEqual({ top: 8, bottom: 8, left: 8, right: 8 });

    const chip = render(<Chip label="Rock" size="sm" onPress={() => {}} />);
    const chipJson = chip.toJSON() as unknown as { props: { className: string } };
    expect(chipJson.props.className).toContain('min-h-[26px]');
    expect(chipJson.props.className).not.toMatch(/(^|\s)h-\[26px\]/);
  });
});
