import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { FontSize, Radius, Spacing } from '@/constants/theme';
import { usePlaceSearch } from '@/hooks/use-place-search';
import { useTheme } from '@/hooks/use-theme';
import { HERE } from '@/model/places';
import type { Place, TripEnds } from '@/model/types';
import { isHere } from '@/network/one-off';

type End = keyof TripEnds;

interface Props {
  /** The places to begin with. An empty Fra is the traveller's position where the app may know it. */
  from: Place | null;
  to: Place | null;
  /** Leaves an empty Fra empty, as when the position could not be read. */
  leaveEmpty?: boolean;
  /** The places used last, the latest first. */
  recent: Place[];
  /** Whether the traveller's position can be picked. */
  mayLocate: boolean;
  /** Both places are picked, and differ from those given. */
  onPicked: (ends: TripEnds) => void;
  /** Leaves the places as they were. Without it there is nothing to go back to. */
  onCancel?: () => void;
}

const ICONS = {
  stop: { name: { ios: 'bus', android: 'directions_bus', web: 'directions_bus' }, fallback: 'H' },
  address: { name: { ios: 'mappin', android: 'location_on', web: 'location_on' }, fallback: '⌖' },
  here: { name: { ios: 'location', android: 'my_location', web: 'my_location' }, fallback: '◎' },
  swap: { name: { ios: 'arrow.up.arrow.down', android: 'swap_vert', web: 'swap_vert' }, fallback: '⇅' },
} satisfies Record<string, { name: SymbolViewProps['name']; fallback: string }>;

function Icon({ icon, color, size = 16 }: { icon: keyof typeof ICONS; color: string; size?: number }) {
  return <SymbolView name={ICONS[icon].name} size={size} tintColor={color} fallback={<Text style={{ color, fontSize: size }}>{ICONS[icon].fallback}</Text>} />;
}

const iconOf = (place: Place): keyof typeof ICONS => (isHere(place) ? 'here' : place.stopPlaceId ? 'stop' : 'address');

/**
 * The fields Fra and Til of the one-off trip, with suggestions from Entur
 * while the traveller types, and the places used last under them. When both
 * places are picked, the search starts by itself. See docs/design/a-til-b.md.
 */
export function PlaceFields({ from, to, leaveEmpty = false, recent, mayLocate, onPicked, onCancel }: Props) {
  const theme = useTheme();
  const [picked, setPicked] = useState<Record<End, Place | null>>({ from, to });
  // Until the traveller has changed the fields, the position is chosen as soon as the app may know it.
  const [touched, setTouched] = useState(leaveEmpty || from !== null || to !== null);
  const places = !touched && mayLocate ? { ...picked, from: HERE } : picked;
  const [editing, setEditing] = useState<End | null>(null);
  const [text, setText] = useState('');
  const { hits, failed, done } = usePlaceSearch(editing ? text : '');

  const take = (next: Record<End, Place | null>) => {
    setPicked(next);
    setTouched(true);
    setEditing(null);
    setText('');
    if (next.from && next.to && next.from.id !== next.to.id) onPicked({ from: next.from, to: next.to });
  };

  // With no field chosen, a place used last goes into the one that is empty.
  const target: End = editing ?? (places.from ? 'to' : 'from');
  const pick = (place: Place) => take({ ...places, [target]: place });
  const other = places[target === 'from' ? 'to' : 'from'];
  // A place cannot be both ends.
  const offered = (place: Place) => place.id !== other?.id;
  const searching = editing !== null && text.trim().length >= 2;

  const field = (end: End, label: string) => (
    <View style={[styles.field, { borderColor: editing === end ? theme.text : theme.border }]}>
      <Text style={[styles.label, styles.fieldLabel, { color: theme.textMuted }]}>{label}</Text>
      <TextInput
        value={editing === end ? text : (places[end]?.name ?? '')}
        onFocus={() => {
          setEditing(end);
          setText('');
        }}
        onChangeText={(next) => {
          setEditing(end);
          setText(next);
        }}
        placeholder={places[end]?.name ?? 'Adresse eller holdeplass'}
        placeholderTextColor={theme.textMuted}
        autoCorrect={false}
        accessibilityLabel={label}
        style={[styles.input, { color: theme.text }]}
      />
    </View>
  );

  const row = (place: Place, key: string) => (
    <Pressable
      key={key}
      onPress={() => pick(place)}
      accessibilityRole="button"
      accessibilityLabel={place.municipality ? `${place.name}, ${place.municipality}` : place.name}
      style={[styles.hit, { borderBottomColor: theme.borderSoft }]}>
      <View style={styles.icon}>
        <Icon icon={iconOf(place)} color={theme.textMuted} />
      </View>
      <View style={styles.hitText}>
        <Text style={[styles.body, { color: theme.text }]}>{place.name}</Text>
        {place.municipality && <Text style={[styles.label, { color: theme.textMuted }]}>{place.municipality}</Text>}
      </View>
    </Pressable>
  );

  // With both places picked, a press would replace one of them unasked: a field is chosen first.
  const choosing = editing !== null || !places[target];
  const used = choosing ? recent.filter(offered) : [];

  return (
    <View>
      <View style={styles.fields}>
        <View style={styles.both}>
          {field('from', 'Fra')}
          {field('to', 'Til')}
        </View>
        <Pressable
          onPress={() => take({ from: places.to, to: places.from })}
          accessibilityRole="button"
          accessibilityLabel="Bytt om stedene"
          hitSlop={8}
          style={[styles.swap, { borderColor: theme.border }]}>
          <Icon icon="swap" color={theme.text} size={18} />
        </Pressable>
      </View>

      {mayLocate && !searching && offered(HERE) && choosing && row(HERE, 'here')}
      {searching && failed && <Text style={[styles.label, styles.note, { color: theme.marginMissed }]}>Fikk ikke søkt hos Entur. Prøv igjen.</Text>}
      {searching && done && !failed && hits.length === 0 && <Text style={[styles.label, styles.note, { color: theme.textMuted }]}>Ingen steder funnet</Text>}
      {searching && hits.filter(offered).map((hit) => row(hit, hit.id))}

      {used.length > 0 && (
        <>
          <Text style={[styles.label, styles.heading, { color: theme.textMuted }]}>Sist brukt</Text>
          {used.map((place) => row(place, `used|${place.id}`))}
        </>
      )}

      {onCancel && (
        <Pressable onPress={onCancel} accessibilityRole="button" style={[styles.cancel, { borderColor: theme.border }]}>
          <Text style={[styles.body, { color: theme.text }]}>Avbryt</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { fontSize: FontSize.body, lineHeight: 19 },
  label: { fontSize: FontSize.label, lineHeight: 16 },
  fields: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, marginTop: Spacing.three },
  both: { flex: 1, gap: Spacing.two },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: Radius.control,
    paddingHorizontal: Spacing.two,
  },
  fieldLabel: { width: 28 },
  // Sixteen points and up, so that the browser on a phone does not zoom in on the field.
  input: { flex: 1, minWidth: 0, fontSize: 16, paddingVertical: 8 },
  swap: { borderWidth: 1, borderRadius: Radius.control, padding: Spacing.two },
  note: { marginTop: Spacing.two },
  heading: { marginTop: Spacing.three },
  hit: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.two, borderBottomWidth: 1, minHeight: 44 },
  icon: { width: 20, alignItems: 'center' },
  hitText: { flex: 1, minWidth: 0 },
  cancel: { alignItems: 'center', borderWidth: 1, borderRadius: Radius.control, paddingVertical: Spacing.two, marginTop: Spacing.three },
});
