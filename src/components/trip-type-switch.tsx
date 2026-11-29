import { Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export interface TripChoice {
  id: string;
  label: string;
}

interface Props {
  choices: TripChoice[];
  value: string | null;
  onChange: (next: string) => void;
  style?: StyleProp<ViewStyle>;
}

/**
 * The switch between the trips on the front page: one choice per saved trip,
 * and "Annen" for the one-off trip. A few choices share the width; with more
 * than there is room for, the row is scrolled sideways.
 * See docs/design/mine-reiser.md.
 */
export function TripSwitch({ choices, value, onChange, style }: Props) {
  const theme = useTheme();
  return (
    <View style={[styles.segment, { backgroundColor: theme.cardHighlight }, style]}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.items}>
      {choices.map(({ id, label }) => {
        const active = id === value;
        return (
          <Pressable
            key={id}
            onPress={() => onChange(id)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            style={[styles.item, active && { backgroundColor: theme.background, borderColor: theme.border }]}>
            <Text numberOfLines={1} style={[styles.text, active ? { color: theme.text, fontWeight: '500' } : { color: theme.textSecondary }]}>
              {label}
            </Text>
          </Pressable>
        );
      })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  segment: { borderRadius: 10, marginBottom: Spacing.two, overflow: 'hidden' },
  items: { flexGrow: 1, padding: 3 },
  // The border is there on every choice, so that the text does not move when one is chosen.
  item: { flexGrow: 1, alignItems: 'center', paddingVertical: 5, paddingHorizontal: Spacing.three, borderRadius: Radius.control, borderWidth: 1, borderColor: 'transparent' },
  text: { fontSize: 14 },
});
