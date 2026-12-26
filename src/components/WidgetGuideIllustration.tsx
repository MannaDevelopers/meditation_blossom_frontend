import React from 'react';
import Svg, { Circle, G, Rect, Text as SvgText } from 'react-native-svg';
import { useAppTheme } from '../hooks/useAppTheme';

// [ISSUE-356] 위젯 추가 방법 3단계 그림. 실제 홈 화면을 단순하게 그린 정지 그림이다.
// 나중에 실제 화면 캡처나 짧은 애니메이션으로 바꿀 수 있도록 단계 번호만 받는다.

const WIDTH = 200;
const HEIGHT = 130;

interface Props {
  step: number;
  os: string;
}

const AppGrid = ({ color, wiggle }: { color: string; wiggle?: boolean }) => (
  <G>
    {[0, 1, 2, 3].map(col =>
      [0, 1].map(row => (
        <Rect
          key={`${col}-${row}`}
          x={62 + col * 20}
          y={22 + row * 22}
          width={13}
          height={13}
          rx={3.5}
          fill={color}
          transform={wiggle ? `rotate(${(col + row) % 2 === 0 ? -6 : 6} ${68 + col * 20} ${28 + row * 22})` : undefined}
        />
      )),
    )}
  </G>
);

const PhoneFrame = ({ stroke, fill }: { stroke: string; fill: string }) => (
  <Rect x={52} y={6} width={96} height={118} rx={14} fill={fill} stroke={stroke} strokeWidth={2} />
);

const WidgetGuideIllustration = ({ step, os }: Props) => {
  const { colors } = useAppTheme();
  const frame = colors.dividerStrong;
  const screen = colors.background;
  const icon = colors.divider;
  const accent = colors.accent;

  return (
    <Svg width={WIDTH} height={HEIGHT} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} accessibilityElementsHidden>
      <PhoneFrame stroke={frame} fill={screen} />
      {step === 0 && (
        <>
          <AppGrid color={icon} wiggle />
          {/* 빈 곳을 길게 누르는 손가락 */}
          <Circle cx={100} cy={92} r={14} fill={accent} opacity={0.25} />
          <Circle cx={100} cy={92} r={7} fill={accent} />
        </>
      )}
      {step === 1 && (
        <>
          <AppGrid color={icon} wiggle />
          {os === 'ios' ? (
            <G>
              <Rect x={58} y={70} width={36} height={18} rx={9} fill={accent} />
              <SvgText x={76} y={83} fontSize={10} fontWeight="bold" fill="#FFFFFF" textAnchor="middle">
                편집
              </SvgText>
              <Rect x={98} y={70} width={44} height={18} rx={9} fill={colors.surface} stroke={accent} strokeWidth={1.5} />
              <SvgText x={120} y={83} fontSize={9} fontWeight="bold" fill={accent} textAnchor="middle">
                위젯 추가
              </SvgText>
            </G>
          ) : (
            <G>
              <Rect x={64} y={96} width={72} height={20} rx={10} fill={colors.surface} stroke={frame} strokeWidth={1} />
              <Rect x={72} y={101} width={10} height={10} rx={2} fill={accent} />
              <SvgText x={108} y={110} fontSize={10} fontWeight="bold" fill={accent} textAnchor="middle">
                위젯
              </SvgText>
            </G>
          )}
        </>
      )}
      {step === 2 && (
        <G>
          {/* 위젯 목록에서 묵상만개 찾기 */}
          {[0, 1, 2].map(row => {
            const isTarget = row === 1;
            return (
              <G key={row}>
                <Rect
                  x={60}
                  y={20 + row * 32}
                  width={80}
                  height={26}
                  rx={8}
                  fill={isTarget ? colors.infoPanelBlue : colors.surface}
                  stroke={isTarget ? accent : icon}
                  strokeWidth={isTarget ? 1.5 : 1}
                />
                <Rect x={66} y={26 + row * 32} width={14} height={14} rx={4} fill={isTarget ? accent : icon} />
                {isTarget ? (
                  <SvgText x={86} y={37 + row * 32} fontSize={10} fontWeight="bold" fill={accent}>
                    묵상만개
                  </SvgText>
                ) : (
                  <Rect x={86} y={31 + row * 32} width={40} height={5} rx={2.5} fill={icon} />
                )}
              </G>
            );
          })}
        </G>
      )}
    </Svg>
  );
};

export default WidgetGuideIllustration;
