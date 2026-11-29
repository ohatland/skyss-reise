import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { TRIP_TYPES } from '@/model/places';
import type { TripId, TripTypeId } from '@/model/types';

interface Props<T extends TripId> {
  value: T;
  onChange: (next: T) => void;
  style?: StyleProp<ViewStyle>;
}

const COMMUTES = Object.keys(TRIP_TYPES) as TripTypeId[];
const LABELS: Record<TripId, string> = { toWork: TRIP_TYPES.toWork.label, fromWork: TRIP_TYPES.fromWork.label, oneOff: 'Annen' };

/** The switch between "Til jobb" and "Fra jobb" from the approved sketches. */
export function TripTypeSwitch(props: Props<TripTypeId>) {
  return <Switch ids={COMMUTES} {...props} />;
}

/** The same with "Annen" for the one-off trip, on the front page. See docs/design/a-til-b.md. */
export function TripSwitch(props: Props<TripId>) {
  return <Switch<TripId> ids={[...COMMUTES, 'oneOff']} {...props} />;
}

function Switch<T extends TripId>({ ids, value, onChange, style }: Props<T> & { ids: T[] }) {
  const theme = useTheme();
  return (
    <View style={[styles.segment, { backgroundColor: theme.cardHighlight }, style]}>
      {ids.map((id) => {
        const active = id === value;
        return (
          <Pressable
            key={id}
            onPress={() => onChange(id)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            style={[
              styles.item,
              active && { backgroundColor: theme.background, borderColor: theme.border, borderWidth: 1 },
            ]}>
            <Text
              numberOfLines={1}
              style={[
                styles.text,
                active ? { color: theme.text, fontWeight: '500' } : { color: theme.textSecondary },
              ]}>
              {LABELS[id]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  segment: { flexDirection: 'row', borderRadius: 10, padding: 3, marginBottom: Spacing.two },
  item: { flex: 1, alignItems: 'center', paddingVertical: 5, borderRadius: Radius.control },
  text: { fontSize: 14 },
});
