// apps/mobile/src/components/patient-chart/anesthesia/VitalsMarks.tsx
// The paper chart's marks, drawn with react-native-svg: systolic as ˅, diastolic as ˄, pulse as
// a dot (research/02-software-ux.md section 6), on the 20-to-200 scale. Used small on the "now"
// view (the trend strip) and large on the page.
//
// Every mark has the same colour whatever its value. A value beyond the scale is pinned to the
// edge and its number is written beside it.
import React from 'react';
import { Circle, G, Line, Path, Text as SvgText } from 'react-native-svg';
import { GRAPH_LINES, graphY, type GraphPoint } from '../../../utils/anesthesia/grid';

export interface MarksProps {
  points: readonly GraphPoint[];
  /** Pixels per minute. */
  pxPerMinute: number;
  /** Minute at the left edge. */
  fromMinute: number;
  height: number;
  width: number;
  color: string;
  gridColor: string;
  /** Size of a mark in pixels. */
  size?: number;
  /** Vertical inset so marks at 20 and 200 stay inside. */
  pad?: number;
  /** Horizontal inset of minute `fromMinute`, so a mark at either end stays whole. */
  inset?: number;
}

export function yFor(value: number, height: number, pad: number): { y: number; offScale: boolean } {
  const { y, offScale } = graphY(value);
  return { y: pad + y * (height - 2 * pad), offScale };
}

export const VitalsMarks: React.FC<MarksProps> = ({
  points,
  pxPerMinute,
  fromMinute,
  height,
  width,
  color,
  gridColor,
  size = 6,
  pad = 8,
  inset = 0,
}) => {
  const xFor = (minute: number) => inset + (minute - fromMinute) * pxPerMinute;
  return (
    <G>
      {GRAPH_LINES.map((value) => {
        const { y } = yFor(value, height, pad);
        return <Line key={value} x1={0} x2={width} y1={y} y2={y} stroke={gridColor} strokeWidth={value % 40 === 0 ? 1 : 0.5} />;
      })}
      {points.map((p, i) => {
        const x = xFor(p.minute);
        if (x < -size || x > width + size) return null;
        const marks: React.ReactNode[] = [];
        if (p.systolic !== null) {
          const { y, offScale } = yFor(p.systolic, height, pad);
          marks.push(
            <Path key="s" d={`M ${x - size} ${y - size} L ${x} ${y} L ${x + size} ${y - size}`} stroke={color} strokeWidth={2} fill="none" />,
          );
          if (offScale) marks.push(<SvgText key="st" x={x + size + 2} y={y + 4} fontSize={10} fill={color}>{String(p.systolic)}</SvgText>);
        }
        if (p.diastolic !== null) {
          const { y, offScale } = yFor(p.diastolic, height, pad);
          marks.push(
            <Path key="d" d={`M ${x - size} ${y + size} L ${x} ${y} L ${x + size} ${y + size}`} stroke={color} strokeWidth={2} fill="none" />,
          );
          if (offScale) marks.push(<SvgText key="dt" x={x + size + 2} y={y + 4} fontSize={10} fill={color}>{String(p.diastolic)}</SvgText>);
        }
        if (p.pulse !== null) {
          const { y, offScale } = yFor(p.pulse, height, pad);
          marks.push(<Circle key="p" cx={x} cy={y} r={size / 2} fill={color} />);
          if (offScale) marks.push(<SvgText key="pt" x={x + size + 2} y={y + 4} fontSize={10} fill={color}>{String(p.pulse)}</SvgText>);
        }
        return <G key={`${p.minute}-${i}`}>{marks}</G>;
      })}
    </G>
  );
};
