import React from 'react';
import { StatusBar, Text } from 'react-native';
import { render } from '@testing-library/react-native';
import { Screen } from '../src/components/layout/Screen';

const statusBarProps = (view: ReturnType<typeof render>) => {
  const bar = view.UNSAFE_getByType(StatusBar as never) as unknown as { props: Record<string, unknown> };
  return bar.props;
};

describe('Screen status bar (Phase 4a)', () => {
  it('MOB-P4-001 default paints an opaque black status bar with light content', () => {
    const view = render(
      <Screen>
        <Text>Body</Text>
      </Screen>,
    );
    expect(view.getByText('Body')).toBeTruthy();
    const props = statusBarProps(view);
    expect(props.barStyle).toBe('light-content');
    expect(props.backgroundColor).toBe('#000000');
    expect(props.translucent).toBe(false);
  });

  it('MOB-P4-002 transparent lets content show through behind the status bar, scrolled or not', () => {
    const scrolled = render(
      <Screen statusBar="transparent">
        <Text>Over art</Text>
      </Screen>,
    );
    expect(statusBarProps(scrolled).backgroundColor).toBe('transparent');
    expect(statusBarProps(scrolled).translucent).toBe(true);
    expect(statusBarProps(scrolled).barStyle).toBe('light-content');

    const fixed = render(
      <Screen statusBar="transparent" scrollable={false}>
        <Text>Fixed</Text>
      </Screen>,
    );
    expect(statusBarProps(fixed).backgroundColor).toBe('transparent');
    expect(statusBarProps(fixed).translucent).toBe(true);
  });
});
