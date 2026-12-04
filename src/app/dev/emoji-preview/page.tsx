import type { ComponentType } from "react";
import AdmissionTickets from "@/components/icons/fluent/admission-tickets";
import ArtistPalette from "@/components/icons/fluent/artist-palette";
import BarChart from "@/components/icons/fluent/bar-chart";
import Bell from "@/components/icons/fluent/bell";
import Bird from "@/components/icons/fluent/bird";
import Books from "@/components/icons/fluent/books";
import Broom from "@/components/icons/fluent/broom";
import BustInSilhouette from "@/components/icons/fluent/bust-in-silhouette";
import BustsInSilhouette from "@/components/icons/fluent/busts-in-silhouette";
import Calendar from "@/components/icons/fluent/calendar";
import CameraWithFlash from "@/components/icons/fluent/camera-with-flash";
import CardIndexDividers from "@/components/icons/fluent/card-index-dividers";
import ChartIncreasing from "@/components/icons/fluent/chart-increasing";
import CheckMarkButton from "@/components/icons/fluent/check-mark-button";
import ChequeredFlag from "@/components/icons/fluent/chequered-flag";
import CircusTent from "@/components/icons/fluent/circus-tent";
import ClapperBoard from "@/components/icons/fluent/clapper-board";
import Clipboard from "@/components/icons/fluent/clipboard";
import ClosedBook from "@/components/icons/fluent/closed-book";
import Cloud from "@/components/icons/fluent/cloud";
import CounterclockwiseArrows from "@/components/icons/fluent/counterclockwise-arrows";
import CrossMark from "@/components/icons/fluent/cross-mark";
import Crown from "@/components/icons/fluent/crown";
import DirectHit from "@/components/icons/fluent/direct-hit";
import DizzyFace from "@/components/icons/fluent/dizzy-face";
import EMail from "@/components/icons/fluent/e-mail";
import Envelope from "@/components/icons/fluent/envelope";
import EnvelopeWithArrow from "@/components/icons/fluent/envelope-with-arrow";
import Eye from "@/components/icons/fluent/eye";
import FileCabinet from "@/components/icons/fluent/file-cabinet";
import FileFolder from "@/components/icons/fluent/file-folder";
import Fire from "@/components/icons/fluent/fire";
import FloppyDisk from "@/components/icons/fluent/floppy-disk";
import Fox from "@/components/icons/fluent/fox";
import FramedPicture from "@/components/icons/fluent/framed-picture";
import Gear from "@/components/icons/fluent/gear";
import GemStone from "@/components/icons/fluent/gem-stone";
import GlobeWithMeridians from "@/components/icons/fluent/globe-with-meridians";
import GraduationCap from "@/components/icons/fluent/graduation-cap";
import Handshake from "@/components/icons/fluent/handshake";
import HourglassNotDone from "@/components/icons/fluent/hourglass-not-done";
import House from "@/components/icons/fluent/house";
import IncomingEnvelope from "@/components/icons/fluent/incoming-envelope";
import Information from "@/components/icons/fluent/information";
import Key from "@/components/icons/fluent/key";
import Label from "@/components/icons/fluent/label";
import LadyBeetle from "@/components/icons/fluent/lady-beetle";
import Laptop from "@/components/icons/fluent/laptop";
import Link from "@/components/icons/fluent/link";
import Locked from "@/components/icons/fluent/locked";
import Loudspeaker from "@/components/icons/fluent/loudspeaker";
import MagnifyingGlass from "@/components/icons/fluent/magnifying-glass";
import Memo from "@/components/icons/fluent/memo";
import Microphone from "@/components/icons/fluent/microphone";
import MusicalNote from "@/components/icons/fluent/musical-note";
import NewButton from "@/components/icons/fluent/new-button";
import OpenBook from "@/components/icons/fluent/open-book";
import OpenFileFolder from "@/components/icons/fluent/open-file-folder";
import OpticalDisk from "@/components/icons/fluent/optical-disk";
import OutboxTray from "@/components/icons/fluent/outbox-tray";
import Package from "@/components/icons/fluent/package";
import Paperclip from "@/components/icons/fluent/paperclip";
import PartyPopper from "@/components/icons/fluent/party-popper";
import PauseButton from "@/components/icons/fluent/pause-button";
import Pencil from "@/components/icons/fluent/pencil";
import Prohibited from "@/components/icons/fluent/prohibited";
import Pushpin from "@/components/icons/fluent/pushpin";
import RedHeart from "@/components/icons/fluent/red-heart";
import Robot from "@/components/icons/fluent/robot";
import RoundPushpin from "@/components/icons/fluent/round-pushpin";
import SatelliteAntenna from "@/components/icons/fluent/satellite-antenna";
import Shield from "@/components/icons/fluent/shield";
import SpeechBalloon from "@/components/icons/fluent/speech-balloon";
import SpiralCalendar from "@/components/icons/fluent/spiral-calendar";
import Stethoscope from "@/components/icons/fluent/stethoscope";
import Trophy from "@/components/icons/fluent/trophy";
import VideoGame from "@/components/icons/fluent/video-game";
import Warning from "@/components/icons/fluent/warning";
import Wastebasket from "@/components/icons/fluent/wastebasket";
import type { EmojiProps } from "@/components/icons/fluent/define-emoji";

/** 开发预览：列出所有内置的 Fluent Emoji Flat 组件，改图标时先来这里看形状。 */
const ALL: [string, ComponentType<EmojiProps>][] = [
  ["admission-tickets", AdmissionTickets],
  ["artist-palette", ArtistPalette],
  ["bar-chart", BarChart],
  ["bell", Bell],
  ["bird", Bird],
  ["books", Books],
  ["broom", Broom],
  ["bust-in-silhouette", BustInSilhouette],
  ["busts-in-silhouette", BustsInSilhouette],
  ["calendar", Calendar],
  ["camera-with-flash", CameraWithFlash],
  ["card-index-dividers", CardIndexDividers],
  ["chart-increasing", ChartIncreasing],
  ["check-mark-button", CheckMarkButton],
  ["chequered-flag", ChequeredFlag],
  ["circus-tent", CircusTent],
  ["clapper-board", ClapperBoard],
  ["clipboard", Clipboard],
  ["closed-book", ClosedBook],
  ["cloud", Cloud],
  ["counterclockwise-arrows", CounterclockwiseArrows],
  ["cross-mark", CrossMark],
  ["crown", Crown],
  ["direct-hit", DirectHit],
  ["dizzy-face", DizzyFace],
  ["e-mail", EMail],
  ["envelope", Envelope],
  ["envelope-with-arrow", EnvelopeWithArrow],
  ["eye", Eye],
  ["file-cabinet", FileCabinet],
  ["file-folder", FileFolder],
  ["fire", Fire],
  ["floppy-disk", FloppyDisk],
  ["fox", Fox],
  ["framed-picture", FramedPicture],
  ["gear", Gear],
  ["gem-stone", GemStone],
  ["globe-with-meridians", GlobeWithMeridians],
  ["graduation-cap", GraduationCap],
  ["handshake", Handshake],
  ["hourglass-not-done", HourglassNotDone],
  ["house", House],
  ["incoming-envelope", IncomingEnvelope],
  ["information", Information],
  ["key", Key],
  ["label", Label],
  ["lady-beetle", LadyBeetle],
  ["laptop", Laptop],
  ["link", Link],
  ["locked", Locked],
  ["loudspeaker", Loudspeaker],
  ["magnifying-glass", MagnifyingGlass],
  ["memo", Memo],
  ["microphone", Microphone],
  ["musical-note", MusicalNote],
  ["new-button", NewButton],
  ["open-book", OpenBook],
  ["open-file-folder", OpenFileFolder],
  ["optical-disk", OpticalDisk],
  ["outbox-tray", OutboxTray],
  ["package", Package],
  ["paperclip", Paperclip],
  ["party-popper", PartyPopper],
  ["pause-button", PauseButton],
  ["pencil", Pencil],
  ["prohibited", Prohibited],
  ["pushpin", Pushpin],
  ["red-heart", RedHeart],
  ["robot", Robot],
  ["round-pushpin", RoundPushpin],
  ["satellite-antenna", SatelliteAntenna],
  ["shield", Shield],
  ["speech-balloon", SpeechBalloon],
  ["spiral-calendar", SpiralCalendar],
  ["stethoscope", Stethoscope],
  ["trophy", Trophy],
  ["video-game", VideoGame],
  ["warning", Warning],
  ["wastebasket", Wastebasket],
];

export default function EmojiPreviewPage() {
  return (
    <div className="min-h-screen bg-white p-8">
      <h1 className="mb-6 text-lg font-semibold text-brand-navy">Fluent Emoji Flat · {ALL.length} 个</h1>
      <div className="grid grid-cols-8 gap-6">
        {ALL.map(([slug, Icon]) => (
          <div key={slug} className="flex flex-col items-center gap-2">
            <Icon size={40} />
            <span className="text-[10px] leading-tight text-neutral-500">{slug}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
