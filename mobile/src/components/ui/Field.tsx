import React from 'react';
import { View, TextInput, TextInputProps, Pressable } from 'react-native';
import { cn } from '../../lib/cn';
import Icon from './Icon';
import { useTranslation } from 'react-i18next';

interface FieldProps extends Omit<TextInputProps, 'style'> {
  icon?: React.ReactNode;
  clearButton?: boolean;
  onClear?: () => void;
  className?: string;
}

export const Field = ({ icon, clearButton, onClear, className, ...props }: FieldProps) => {
  const { t } = useTranslation('search');
  return (
    <View
      className={cn('flex-row items-center h-[44px] px-3.5 bg-s2 border border-ln2 rounded-full gap-2.5', className)}
    >
      {icon}
      {/* Full pill height: Android scrolls a focused input's own box above the keyboard, and a
          text-line-high box left the pill's lower half under it. */}
      <TextInput
        {...props}
        className="flex-1 self-stretch text-t1 text-bm font-sans p-0"
        textAlignVertical="center"
        placeholderTextColor="#7E7E8C"
      />
      {clearButton && onClear ? (
        <Pressable
          onPress={onClear}
          accessibilityRole="button"
          accessibilityLabel={t('field.clear')}
          hitSlop={10}
          className="w-7 h-7 rounded-full items-center justify-center"
        >
          <Icon name="close" size={14} color="#9A9AA8" />
        </Pressable>
      ) : null}
    </View>
  );
};
