import React, { useEffect, useRef } from 'react';
import PropTypes from 'prop-types';
import { DropdownOption } from '../../ui';
import { IconAngleLeft, IconAngleRight } from '../../ui/icons';
import {
  ClickListGroupLabel,
  ClickListHead,
  ClickListRank,
  ClickListRow,
  ClickListSelectionSummary,
  ClickMapEyebrow,
  ClickMapHeadline,
  ClickMapPanelCard,
  ClickMapPanelHeader,
  ClickMapPanelTitle,
  ClickMapRageToggleControl,
  ClickMapRageToggleInput,
  ClickMapRageToggleLabel,
  ClickMapRailLayout,
  InsightsCard,
  InsightsListFade,
  InsightsListViewport,
  InsightsRailBody,
  InspectTargetLabel,
  InspectTargetList,
  InsightsStateBody,
  PageScopeCard,
  PageScopeHeader,
  PageScopeMeta,
  PageScopeTitle,
  PageViewDropdown,
  PageViewHeaderControls,
  PageViewPagerCount,
  PageViewStepButton,
  PageViewStepper,
  TimestampChip,
  TimestampChipRow
} from './ScBehaviorLensPageInsights';
import InsightsModeTabs, {
  INSIGHTS_MODE_CLICK_MAPS,
  INSIGHTS_MODE_INSPECT,
  INSIGHTS_MODE_SCROLL_MAPS
} from './InsightsModeTabs';
import { HEATMAP_FILTER_ALL, HEATMAP_FILTER_RAGE } from './behaviorLensHeatmap';
import { formatClickShare } from './behaviorLensClickMap';
import ScrollMapRail from './ScrollMapRail';
import InspectModeRail from './InspectModeRail';
import { formatReplayTimestamp } from '../shared/behaviorLensNoteTimestamps';
import useScrollEdgeFades from '../shared/useScrollEdgeFades';

const formatCount = value => Number(value || 0).toLocaleString('en-US');

const formatPageViewRange = pageView => {
  if (!pageView) {
    return '';
  }
  const start = formatReplayTimestamp(pageView.startOffset);
  const end = formatReplayTimestamp(pageView.endOffset);
  return start === end ? start : `${start} – ${end}`;
};

// Page scope selector. A recording with one reconstructed document needs no
// duplicate URL row; the URL is already visible above the stage.
const PageViewPicker = ({ onPageViewChange, pageView = null, pageViews }) => {
  if (pageViews.length <= 1) {
    return null;
  }
  const currentIndex = pageView ? pageViews.findIndex(item => item.id === pageView.id) : -1;
  const rangeLabel = formatPageViewRange(pageView);

  return (
    <>
      <PageScopeHeader>
        <PageScopeTitle>{`Page views (${pageViews.length})`}</PageScopeTitle>
        <PageViewHeaderControls>
          {rangeLabel && <PageScopeMeta>{rangeLabel}</PageScopeMeta>}
          <PageViewStepper role="group" aria-label="Step through page views">
            <PageViewStepButton
              type="button"
              aria-label="Previous page view"
              disabled={currentIndex <= 0}
              onClick={() => onPageViewChange(pageViews[currentIndex - 1].id)}
              data-testid="behaviorlens-page-view-prev"
            >
              <IconAngleLeft aria-hidden="true" />
            </PageViewStepButton>
            {pageView && (
              <PageViewPagerCount>{`${pageView.rank} of ${pageViews.length}`}</PageViewPagerCount>
            )}
            <PageViewStepButton
              type="button"
              aria-label="Next page view"
              disabled={currentIndex < 0 || currentIndex >= pageViews.length - 1}
              onClick={() => onPageViewChange(pageViews[currentIndex + 1].id)}
              data-testid="behaviorlens-page-view-next"
            >
              <IconAngleRight aria-hidden="true" />
            </PageViewStepButton>
          </PageViewStepper>
        </PageViewHeaderControls>
      </PageScopeHeader>
      <PageViewDropdown
        size="small"
        forceWidth
        searchable="Search page views"
        noResultFoundText="No matching page views"
        placeholder="Select a page view"
        value={pageView?.id || ''}
        onChange={onPageViewChange}
        aria-label="Page view analysed by Page Insights"
        data-testid="behaviorlens-page-view-select"
      >
        {pageViews.map(item => (
          <DropdownOption key={item.id} value={item.id}>
            {`${item.rank}. ${item.label} · ${formatCount(item.clickCount)} ${item.clickCount === 1 ? 'click' : 'clicks'}`}
          </DropdownOption>
        ))}
      </PageViewDropdown>
    </>
  );
};

PageViewPicker.propTypes = {
  onPageViewChange: PropTypes.func.isRequired,
  pageView: PropTypes.object,
  pageViews: PropTypes.array.isRequired
};

// Every clicked element of the page view, written out directly with its click
// times beside it. Elements the map can draw come first, numbered like their
// bubbles; clicks on elements not on the page at this frame follow, unnumbered,
// under "Not on the page right now". A time seeks this stage — Page Insights keeps
// its own playback, so reading a click never throws the reviewer back to
// Session Replay. The element row selects the hotspot the map already numbers.
const ClickListPanel = ({
  onFilterChange, onSeek, onSelectHotspot, rage, rows, selectedHotspotId = null, totalClicks = 0
}) => {
  const selectedRowRef = useRef(null);
  const visibleRows = [...rows.drawn, ...rows.undrawn];
  const firstUndrawnId = rows.undrawn[0]?.id;
  const total = visibleRows.length;
  const scrollContentKey = visibleRows.map(row => `${row.id}:${row.times.length}`).join('|');
  const { fadeBottom, fadeTop, scrollRef } = useScrollEdgeFades(scrollContentKey);

  // A hotspot selected on the page can be far below the rail's current
  // position. Reveal its matching row without pulling an already-visible row
  // away from where the reviewer is reading.
  useEffect(() => {
    selectedRowRef.current?.scrollIntoView?.({
      behavior: 'smooth',
      block: 'nearest'
    });
  }, [selectedHotspotId]);

  return (
    <ClickMapPanelCard
      id="behaviorlens-click-list-card"
      data-testid="behaviorlens-click-list-card"
      $scrollable
    >
      <ClickMapPanelHeader>
        <ClickMapPanelTitle>
          <ClickMapEyebrow>Interaction Overview</ClickMapEyebrow>
          <ClickMapHeadline>
            {`Clicked Elements · ${total.toLocaleString('en-US')}`}
          </ClickMapHeadline>
        </ClickMapPanelTitle>
        <ClickMapRageToggleLabel>
          <ClickMapRageToggleInput
            type="checkbox"
            checked={rage}
            onChange={event => onFilterChange(
              event.target.checked ? HEATMAP_FILTER_RAGE : HEATMAP_FILTER_ALL
            )}
          />
          <ClickMapRageToggleControl $checked={rage} aria-hidden="true" />
          <span>Only Rage Clicks</span>
        </ClickMapRageToggleLabel>
      </ClickMapPanelHeader>
      {total === 0 ? (
        <InsightsStateBody data-testid="behaviorlens-click-list-empty">
          {rage
            ? 'No rage click was recorded in this frame.'
            : 'No click was recorded in this frame.'}
        </InsightsStateBody>
      ) : (
        <InsightsListViewport>
          <InspectTargetList ref={scrollRef} data-testid="behaviorlens-click-list" $compact>
            {visibleRows.map(row => {
              const selected = row.clickable && row.id === selectedHotspotId;
              const share = selected ? formatClickShare(row.count, totalClicks) : '';
              return (
                <React.Fragment key={row.id}>
                {row.id === firstUndrawnId && (
                  <ClickListGroupLabel data-testid="behaviorlens-click-list-undrawn-label">
                    Not on the page right now
                  </ClickListGroupLabel>
                )}
                <ClickListRow
                  ref={selected ? selectedRowRef : null}
                  $active={selected}
                  $rage={rage}
                  $muted={!row.clickable}
                  data-testid="behaviorlens-click-list-row"
                >
                  <div data-testid={selected ? 'behaviorlens-selected-hotspot' : undefined}>
                    <ClickListHead
                      as={row.clickable ? 'button' : 'div'}
                      type={row.clickable ? 'button' : undefined}
                      $ranked={Number.isFinite(row.rank)}
                      $static={!row.clickable}
                      aria-pressed={row.clickable ? selected : undefined}
                      onClick={row.clickable
                        ? () => onSelectHotspot(selected ? null : row.id)
                        : undefined}
                    >
                      {Number.isFinite(row.rank) && (
                      <ClickListRank $active={selected} $rage={rage}>{row.rank}</ClickListRank>
                      )}
                      {/* The chips below preserve every click moment; the
                        compact tally is added only while this row is selected. */}
                      <InspectTargetLabel $active={selected} title={row.label}>
                        {row.label}
                      </InspectTargetLabel>
                    </ClickListHead>
                    <TimestampChipRow $indent={Number.isFinite(row.rank)}>
                      {row.times.map(time => (
                        <TimestampChip
                          key={time.key}
                          type="button"
                          $rage={rage || time.isRageClick}
                          $selected={selected}
                          // No hover text; screen readers still hear what the time is.
                          aria-label={`${formatReplayTimestamp(time.offset)}, ${time.isRageClick
                            ? `${time.count} click${time.count === 1 ? '' : 's'}, including ${time.rageClickCount} rage`
                            : `${time.count} click${time.count === 1 ? '' : 's'}`}. Play from here`}
                          onClick={() => {
                            if (row.clickable) {
                              onSeek(time.offset);
                              // Playing from a click also selects its element's
                              // row, the same as clicking the row itself.
                              if (!selected) onSelectHotspot(row.id);
                            } else {
                              // Seeking to an undrawn element's click brings it
                              // onto the page; select its hotspot once drawn.
                              onSeek(time.offset, {
                                eventIndexes: time.eventIndexes,
                                nodeId: row.nodeId
                              });
                            }
                          }}
                        >
                          {formatReplayTimestamp(time.offset)}
                          {time.count > 1 ? ` ×${time.count}` : ''}
                        </TimestampChip>
                      ))}
                      {selected && (
                      <ClickListSelectionSummary>
                        {`${formatCount(row.count)} ${row.count === 1 ? 'click' : 'clicks'}${share ? ` · ${share}` : ''}${
                          row.rageClickCount > 0
                            ? ` · ${formatCount(row.rageClickCount)} rage ${row.rageClickCount === 1 ? 'click' : 'clicks'}`
                            : ''}`}
                      </ClickListSelectionSummary>
                      )}
                    </TimestampChipRow>
                  </div>
                </ClickListRow>
                </React.Fragment>
              );
            })}
          </InspectTargetList>
          <InsightsListFade
            aria-hidden="true"
            $edge="top"
            $height={36}
            $opacity={fadeTop}
          />
          <InsightsListFade
            aria-hidden="true"
            $edge="bottom"
            $height={36}
            $opacity={fadeBottom}
          />
        </InsightsListViewport>
      )}
    </ClickMapPanelCard>
  );
};

ClickListPanel.propTypes = {
  onFilterChange: PropTypes.func.isRequired,
  onSeek: PropTypes.func.isRequired,
  onSelectHotspot: PropTypes.func.isRequired,
  rage: PropTypes.bool.isRequired,
  rows: PropTypes.object.isRequired,
  selectedHotspotId: PropTypes.string,
  totalClicks: PropTypes.number
};

const PageInsightsRail = ({
  activeMode,
  clickAnalysis,
  clickCountsByNode,
  clickList,
  filter,
  hoveredTargetNodeId = null,
  inspectTargets,
  onFilterChange,
  onHoverTarget,
  onModeChange,
  onPageViewChange,
  onSeek,
  onSelectHotspot,
  onSelectTarget,
  onSelectorModeChange,
  pageView = null,
  pageViews,
  scrollMap,
  selectedElement = null,
  selectedHotspot = null,
  selectorMode
}) => {
  const isRageView = filter === HEATMAP_FILTER_RAGE;
  return (
    <>
      <InsightsModeTabs
        activeAccent={activeMode === INSIGHTS_MODE_CLICK_MAPS ? '#104877' : undefined}
        activeMode={activeMode}
        onModeChange={onModeChange}
      />
      <InsightsRailBody
        $clickMap={activeMode === INSIGHTS_MODE_CLICK_MAPS}
        $inspect={activeMode === INSIGHTS_MODE_INSPECT}
      >
        {pageViews.length > 1 && pageView && (
        <PageScopeCard data-testid="behaviorlens-page-insights-scope">
          <PageViewPicker
            onPageViewChange={onPageViewChange}
            pageView={pageView}
            pageViews={pageViews}
          />
        </PageScopeCard>
        )}
        {!pageView && (
        <InsightsCard data-testid="behaviorlens-page-insights-scope">
          <InsightsStateBody style={{ marginTop: 10 }}>
            This recording contains no reconstructed page.
          </InsightsStateBody>
        </InsightsCard>
        )}
        {activeMode === INSIGHTS_MODE_CLICK_MAPS && (
        <ClickMapRailLayout>
          <ClickListPanel
            onFilterChange={onFilterChange}
            onSeek={onSeek}
            onSelectHotspot={onSelectHotspot}
            rage={isRageView}
            rows={clickList}
            selectedHotspotId={selectedHotspot?.id || null}
            totalClicks={clickAnalysis.totalClicks}
          />
        </ClickMapRailLayout>
        )}
        {activeMode === INSIGHTS_MODE_SCROLL_MAPS && (
        <ScrollMapRail scrollMap={scrollMap} />
        )}
        {activeMode === INSIGHTS_MODE_INSPECT && (
        <InspectModeRail
          clickCountsByNode={clickCountsByNode}
          hoveredNodeId={hoveredTargetNodeId}
          onHoverTarget={onHoverTarget}
          onSelectTarget={onSelectTarget}
          onSelectorModeChange={onSelectorModeChange}
          selectedElement={selectedElement}
          selectorMode={selectorMode}
          targets={inspectTargets}
        />
        )}
      </InsightsRailBody>
    </>
  );
};

PageInsightsRail.propTypes = {
  activeMode: PropTypes.string.isRequired,
  clickAnalysis: PropTypes.object.isRequired,
  clickCountsByNode: PropTypes.instanceOf(Map).isRequired,
  clickList: PropTypes.object.isRequired,
  filter: PropTypes.string.isRequired,
  hoveredTargetNodeId: PropTypes.number,
  inspectTargets: PropTypes.array.isRequired,
  onFilterChange: PropTypes.func.isRequired,
  onHoverTarget: PropTypes.func.isRequired,
  onModeChange: PropTypes.func.isRequired,
  onPageViewChange: PropTypes.func.isRequired,
  onSeek: PropTypes.func.isRequired,
  onSelectHotspot: PropTypes.func.isRequired,
  onSelectTarget: PropTypes.func.isRequired,
  onSelectorModeChange: PropTypes.func.isRequired,
  pageView: PropTypes.object,
  pageViews: PropTypes.array.isRequired,
  scrollMap: PropTypes.object.isRequired,
  selectedElement: PropTypes.object,
  selectedHotspot: PropTypes.object,
  selectorMode: PropTypes.string.isRequired
};

export default PageInsightsRail;
