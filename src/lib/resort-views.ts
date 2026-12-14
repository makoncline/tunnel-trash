export const resortViews = [
  {
    id: "breckenridge",
    name: "Breckenridge",
    scene: "Peak 8",
    description:
      "Peak 8 rises above a wide saddle and the ski trails of the Tenmile Range.",
  },
  {
    id: "arapahoe-basin",
    name: "Arapahoe Basin",
    scene: "East Wall",
    description:
      "Steep snow chutes split the rock towers on Arapahoe Basin’s East Wall.",
  },
  {
    id: "winter-park",
    name: "Winter Park",
    scene: "Parry Peak",
    description:
      "The Bear Claw cuts deep grooves into the broad summit of Parry Peak above Winter Park.",
  },
  {
    id: "keystone",
    name: "Keystone",
    scene: "Dercum Mountain",
    description:
      "Lights trace the bends in the ski runs from Dercum Mountain down to River Run at dusk.",
  },
  {
    id: "beaver-creek",
    name: "Beaver Creek",
    scene: "Above Avon",
    description:
      "A broad snowy crest above a wooded ridge with a fan of open runs and islands of trees.",
  },
  {
    id: "loveland",
    name: "Loveland",
    scene: "Grays & Torreys",
    description:
      "Grays and Torreys peaks rise above the windblown ridges of Loveland Basin.",
  },
  {
    id: "copper",
    name: "Copper Mountain",
    scene: "Front face",
    description:
      "Snow trails fan out from Copper Mountain’s broad crest above Center Village and its halfpipe.",
  },
  {
    id: "eldora",
    name: "Eldora",
    scene: "Arapaho Peaks",
    description:
      "The two Arapaho summits rise above a broad snow ridge and the Lookout at Eldora.",
  },
  {
    id: "vail",
    name: "Vail",
    scene: "Mount of the Holy Cross",
    description:
      "Mount of the Holy Cross rises beyond Vail’s open bowls and a small Back Bowls sign.",
  },
  {
    id: "monarch",
    name: "Monarch Mountain",
    scene: "Mount Shavano",
    description:
      "The Angel of Shavano snowfield forks below a saddle in the Sawatch Range above Salida.",
  },
  {
    id: "steamboat",
    name: "Steamboat",
    scene: "Mount Werner",
    description:
      "Snowy runs sweep across Mount Werner above the Yampa Valley and the small roof of the More Barn.",
  },
] as const;
export type ResortView = (typeof resortViews)[number];

export function resortViewForDate(denverDate: string) {
  const day = Date.parse(denverDate + "T00:00:00Z") / 86_400_000;
  return resortViews[day % resortViews.length]!;
}
