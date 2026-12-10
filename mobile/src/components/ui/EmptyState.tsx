import React from 'react';
import { View } from 'react-native';
import { Text } from './Text';
import { Button } from './Button';
import Icon from './Icon';

interface EmptyStateAction {
  label: string;
  onPress: () => void;
}

interface EmptyStateProps {
  icon: React.ComponentProps<typeof Icon>['name'];
  title: string;
  body?: string;
  action?: EmptyStateAction;
  /** Rendered in place of the default action button, e.g. a screen's own Button. */
  children?: React.ReactNode;
}

/**
 * The "nothing here yet" layout GuestPrompt uses for account-only content — a round icon tile,
 * a title, an optional line and an optional action — for any empty screen. No call sites yet.
 */
export const EmptyState = ({ icon, title, body, action, children }: EmptyStateProps) => (
  <View className="px-8 py-16 items-center">
    <View className="w-16 h-16 rounded-full bg-s2 items-center justify-center mb-5">
      <Icon name={icon} size={28} color="#9A9AA8" />
    </View>
    <Text className="text-t1 text-h2 font-semibold text-center mb-2">{title}</Text>
    {body ? <Text className="text-t2 text-bm text-center mb-6">{body}</Text> : null}
    {children ??
      (action ? (
        <Button variant="accent" onPress={action.onPress} accessibilityLabel={action.label}>
          {action.label}
        </Button>
      ) : null)}
  </View>
);
