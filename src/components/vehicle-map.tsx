import { useForegroundPermissions } from 'expo-location';
import { useEffect, useMemo } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';

import { Colors, FontSize } from '@/constants/theme';
import { delayBadge, delayStatus, headingDegrees, markerText, regionAround } from '@/core/map';
import type { MarginStatus } from '@/core/transfer';
import type { StopLocation, VehiclePosition } from '@/entur/vehicles';
import { useColorScheme } from '@/hooks/use-color-scheme';

export interface VehicleMapProps {
  vehicles: VehiclePosition[];
  /** The stops, which also decide where the map opens. */
  stops: StopLocation[];
  /** False to leave the dots of the stops out, as among every bus, where they are only noise. */
  showStops?: boolean;
  selectedId: string | null;
  onSelect: (vehicleId: string | null) => void;
  /** The lines of one trip: the way of each vehicle, and the walks, which are dashed. */
  routes?: MapRoute[];
  /** What the map opens around, where that is more than the stops: every point of a trip. */
  around?: { latitude: number; longitude: number }[];
  /** True to write the name of each stop beside its dot, as for the few stops of one trip. */
  stopNames?: boolean;
}

/** One line on the map. */
export interface MapRoute {
  key: string;
  kind: 'ride' | 'walk';
  points: { latitude: number; longitude: number }[];
}

/**
 * The marker colours are the same in light and dark, so that a bus stands out
 * from the map whatever is under it: a disc in the colour of the delay with a
 * white edge, and the line number white on dark beside it.
 */
const FILL: Record<MarginStatus, string> = {
  good: Colors.light.marginGood,
  tight: Colors.light.marginTight,
  missed: Colors.light.marginMissed,
};

/** The map: the stops as small dots, each bus as a disc with a label for its line and delay, and the traveller. */
export function VehicleMap({ vehicles, stops, showStops = true, selectedId, onSelect, routes = [], around, stopNames = false }: VehicleMapProps) {
  const scheme = useColorScheme();
  const [permission, request] = useForegroundPermissions();

  // Asked once, when the map is first opened. The position is shown on the map and goes nowhere else.
  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain && permission.status === 'undetermined') void request();
  }, [permission, request]);

  // Where the map opens: around the stops, which do not move. Worked out once they are known.
  const region = useMemo(() => regionAround(around ?? stops), [around, stops]);
  const dark = scheme === 'dark';

  return (
    <MapView
      key={stops.length === 0 ? 'empty' : 'stops'}
      style={styles.map}
      initialRegion={region}
      showsUserLocation={permission?.granted ?? false}
      userInterfaceStyle={scheme === 'dark' ? 'dark' : 'light'}
      onPress={() => onSelect(null)}>
      {routes.map((route) =>
        route.kind === 'walk' ? (
          // A walk is dashed: lengths of line and gap in points, which Apple Maps and Android both draw.
          <Polyline key={route.key} coordinates={route.points} strokeColor={dark ? WALK_COLOR.dark : WALK_COLOR.light} strokeWidth={3} lineDashPattern={[6, 6]} lineCap="butt" />
        ) : (
          <Polyline key={route.key} coordinates={route.points} strokeColor={RIDE_COLOR} strokeWidth={5} lineCap="round" lineJoin="round" />
        ),
      )}
      {(showStops ? stops : []).map((stop) => (
        <Marker
          key={`${stop.id}|${stopNames ? stop.name : ''}`}
          coordinate={stop}
          anchor={{ x: 0.5, y: 0.5 }}
          tracksViewChanges={false}
          title={stop.name}
          accessibilityLabel={`Holdeplass ${stop.name}`}>
          {stopNames ? <NamedStop name={stop.name} /> : <View style={styles.stop} />}
        </Marker>
      ))}
      {vehicles.map((vehicle) => {
        const selected = vehicle.vehicleId === selectedId;
        return (
          <Marker
            // The text is part of the key, so that the label is drawn again when the delay changes.
            key={`${vehicle.vehicleId}|${markerText(vehicle.line, vehicle.delaySeconds)}|${Math.round((vehicle.bearing ?? -1) / 15)}|${selected}`}
            coordinate={vehicle}
            // Android and Google Maps pin the marker by this; Apple Maps always pins it by its middle.
            anchor={{ x: 0.5, y: 0.5 }}
            tracksViewChanges={false}
            zIndex={selected ? 2 : 1}
            onPress={(event) => {
              event.stopPropagation();
              onSelect(vehicle.vehicleId);
            }}
            accessibilityLabel={`${vehicle.line} mot ${vehicle.destination}`}>
            <BusMarker vehicle={vehicle} selected={selected} />
          </Marker>
        );
      })}
    </MapView>
  );
}

/**
 * The disc is what is pinned to the position of the bus, and the label hangs
 * beside it. On iPhone the marker is no larger than the disc, and the label is
 * drawn outside it: the map library places a marker by the middle of its
 * frame and gets a frame that changes size wrong (react-native-maps issue
 * 5965), so the frame is small and never changes. Android draws only what is
 * inside the frame, so there it is as wide to the left of the disc as to the
 * right, which keeps the disc in the middle.
 */
const DISC_SIZE = 26;
const BOX_SIZE = 30;
const LABEL_HEIGHT = 20;
const LABEL_ROOM = Platform.OS === 'ios' ? 0 : 84;
const BOX_WIDTH = BOX_SIZE + 2 * LABEL_ROOM;

/**
 * How wide the label is for its text. Given outright: the label hangs outside
 * the frame of the marker, where it would otherwise get no room and be cut to
 * "4…". Wide enough for bold digits and letters at the size of the label.
 */
export function labelWidth(text: string): number {
  return Math.ceil(text.length * 7.2) + 16;
}

/** The delay in the label, light enough to read on the dark label. */
const LABEL_DELAY: Record<MarginStatus, string> = { good: '#ffffff', tight: '#fac775', missed: '#f09595' };

/** The way of a vehicle, in the blue of a chosen bus, and a walk, dark on the light map and light on the dark. */
const RIDE_COLOR = '#378add';
const WALK_COLOR = { light: '#3d3d3a', dark: '#f1efe8' };

/**
 * A stop with its name. As with a bus, the dot is what is pinned, and the name
 * hangs outside the frame on iPhone, where the frame must be small and never
 * change. The name hangs to the left, so that it does not lie under the label
 * of a bus that stands at the stop, which hangs to the right.
 */
const STOP_SIZE = 12;
const NAME_HEIGHT = 18;
const NAME_ROOM = Platform.OS === 'ios' ? 0 : 150;
const STOP_BOX_WIDTH = STOP_SIZE + 2 * NAME_ROOM;

/** How wide the name of a stop is written. Given outright, as for the label of a bus, since it hangs outside the frame. */
export function stopNameWidth(name: string): number {
  return Math.min(Math.ceil(name.length * 6.6) + 12, 190);
}

function NamedStop({ name }: { name: string }) {
  return (
    <View style={styles.namedStop} collapsable={false}>
      <View style={[styles.name, { width: stopNameWidth(name) }]}>
        <Text style={styles.nameText} numberOfLines={1}>
          {name}
        </Text>
      </View>
      <View style={[styles.stop, styles.namedDot]} />
    </View>
  );
}

/**
 * One bus: a disc in the colour of its delay with an arrow for the way it is
 * heading, and a label beside it with the line number and the delay.
 */
function BusMarker({ vehicle, selected }: { vehicle: VehiclePosition; selected: boolean }) {
  const degrees = headingDegrees(vehicle.bearing);
  const badge = delayBadge(vehicle.delaySeconds);
  const status = delayStatus(vehicle.delaySeconds);
  return (
    // Not collapsable: the map library sizes the marker by its first native view, which must be this one.
    <View style={styles.marker} collapsable={false}>
      <View style={[styles.label, { width: labelWidth(markerText(vehicle.line, vehicle.delaySeconds)) }, selected && styles.selected]}>
        <Text style={styles.labelText} numberOfLines={1} ellipsizeMode="clip">
          {vehicle.line}
          {badge && <Text style={{ color: LABEL_DELAY[status] }}> {badge}</Text>}
        </Text>
      </View>
      <View style={[styles.disc, { backgroundColor: FILL[status] }, selected && styles.selected]}>
        {degrees !== null && (
          <View style={[styles.turn, { transform: [{ rotate: `${degrees}deg` }] }]}>
            <View style={styles.arrow} />
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  marker: { width: BOX_WIDTH, height: BOX_SIZE },
  disc: {
    position: 'absolute',
    left: (BOX_WIDTH - DISC_SIZE) / 2,
    top: (BOX_SIZE - DISC_SIZE) / 2,
    width: DISC_SIZE,
    height: DISC_SIZE,
    borderRadius: DISC_SIZE / 2,
    borderWidth: 2,
    borderColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // What is turned to the bearing: a square as large as the inside of the disc, which turns about the middle of the disc.
  turn: { width: DISC_SIZE - 4, height: DISC_SIZE - 4, alignItems: 'center', justifyContent: 'center' },
  // A white triangle pointing up. Its weight lies a third of the way up from its base, two points under the middle
  // of its box, so the box is lifted by that much: the triangle then looks centred whichever way it is turned.
  arrow: {
    width: 0,
    height: 0,
    marginBottom: 4,
    borderLeftWidth: 5.5,
    borderRightWidth: 5.5,
    borderBottomWidth: 12,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: '#ffffff',
  },
  label: {
    position: 'absolute',
    left: (BOX_WIDTH + DISC_SIZE) / 2 + 1,
    top: (BOX_SIZE - LABEL_HEIGHT) / 2,
    height: LABEL_HEIGHT,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: '#ffffff',
    backgroundColor: '#1f1f1e',
  },
  labelText: { color: '#ffffff', fontSize: FontSize.label, lineHeight: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  selected: { borderColor: '#378add' },
  map: { flex: 1 },
  namedStop: { width: STOP_BOX_WIDTH, height: STOP_SIZE },
  namedDot: { position: 'absolute', left: NAME_ROOM, top: 0 },
  name: {
    position: 'absolute',
    right: NAME_ROOM + STOP_SIZE + 3,
    top: (STOP_SIZE - NAME_HEIGHT) / 2,
    height: NAME_HEIGHT,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.92)',
  },
  nameText: { color: '#1f1f1e', fontSize: FontSize.label, lineHeight: 15, fontWeight: '500' },
  stop: { width: 12, height: 12, borderRadius: 6, backgroundColor: '#ffffff', borderWidth: 3, borderColor: '#1f1f1e' },
});
