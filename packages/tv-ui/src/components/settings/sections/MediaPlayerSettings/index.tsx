import ISO6391 from "iso-639-1";
import React, { useMemo, useState } from "react";
import { Card, Form, Nav, Tab } from "react-bootstrap";
import { useTvConfig } from "../../../../config/tvConfig";
import useStashTvConfig from "../../../../hooks/useStashTvConfig";
import { useCurrentChannelEntityType } from "../../../../hooks/useMediaItemFilters";
import { usePlaybackPositionOptions } from "../../../../hooks/usePlaybackPositionOptions";
import Slider from "../../../controls/slider";
import Select from "../../Select";
import Switch from "../../Switch";
import "./MediaPlayerSettings.scss";
import type { ChannelSourceEntityType } from "../../../channels/channel-config";

const entityTypeLabels = { scene: "Scenes", marker: "Markers" } as const satisfies Record<
  ChannelSourceEntityType,
  string
>;
import { useShallow } from "zustand/react/shallow";

type LanguageOption = { label: string; value: string };

/** Integer input values: a number, or undefined when it's empty */
function parseOptionalInt(event: React.ChangeEvent<HTMLInputElement>) {
  return event.currentTarget.value ? Number.parseInt(event.currentTarget.value) : undefined;
}

/** The settings panel's Media Player section: playback, preview modes, where scenes start and end, subtitles, CRT */
export function MediaPlayerSettings() {
  const {
    data: { subtitleLanguage },
    update: updateStashTvConfig,
  } = useStashTvConfig();
  const currentEntityType = useCurrentChannelEntityType();
  // Opens on the type the current channel plays
  const [entityType, setEntityType] = useState<ChannelSourceEntityType>(currentEntityType ?? "scene");
  const { startPositionOptions, endPositionOptions } = usePlaybackPositionOptions();
  const {
    autoPlay,
    scenePreviewOnly,
    markerPreviewOnly,
    startPosition,
    endPosition,
    playLength,
    minPlayLength,
    maxPlayLength,
    crtEffect,
    crtEffectStrength,
    set: setTvConfig,
  } = useTvConfig(
    useShallow((state) => ({
      autoPlay: state.autoPlay,
      scenePreviewOnly: state.scenePreviewOnly,
      markerPreviewOnly: state.markerPreviewOnly,
      startPosition: state.startPosition,
      endPosition: state.endPosition,
      playLength: state.playLength,
      minPlayLength: state.minPlayLength,
      maxPlayLength: state.maxPlayLength,
      crtEffect: state.crtEffect,
      crtEffectStrength: state.crtEffectStrength,
      set: state.set,
    })),
  );

  const subtitlesList = useMemo(
    () =>
      ISO6391.getAllNames()
        .map(
          (name): LanguageOption => ({
            label: name,
            value: ISO6391.getCode(name),
          }),
        )
        .sort((a, b) => a.label.localeCompare(b.label)),
    [],
  );

  const currentSubtitles = subtitleLanguage
    ? {
        label: ISO6391.getName(subtitleLanguage),
        value: subtitleLanguage,
      }
    : undefined;

  return (
    <>
      <Form.Group>
        <Switch
          id="auto-play"
          label="Auto Play"
          checked={autoPlay}
          onChange={(event) => setTvConfig("autoPlay", event.target.checked)}
        />
        <Form.Text className="text-muted">Automatically play scenes.</Form.Text>
      </Form.Group>

      <Form.Group>
        <label htmlFor="subtitle-language">Subtitle Language</label>
        <Select<LanguageOption>
          inputId="subtitle-language"
          value={currentSubtitles}
          onChange={(newValue: LanguageOption | null) => {
            if (!newValue) return;
            updateStashTvConfig({ subtitleLanguage: newValue.value });
          }}
          options={subtitlesList}
          placeholder="Select a subtitle language"
        />
        <Form.Text className="text-muted">Select the language to use for subtitles if available.</Form.Text>
      </Form.Group>

      {/* Tabs joined onto a card holding what they show (see docs/settings-panel.md § "Scene and marker settings") */}
      <Tab.Container
        id="media-player-entity-type"
        activeKey={entityType}
        onSelect={(key) => key && setEntityType(key as ChannelSourceEntityType)}
        mountOnEnter
        unmountOnExit
      >
        <div className="entity-type-settings">
          <Nav variant="tabs">
            {(Object.keys(entityTypeLabels) as ChannelSourceEntityType[]).map((type) => (
              <Nav.Item key={type}>
                <Nav.Link eventKey={type}>{entityTypeLabels[type]}</Nav.Link>
              </Nav.Item>
            ))}
          </Nav>
          <Card>
            <Card.Body>
              <Tab.Content>
                <Tab.Pane eventKey="scene">
                  <Form.Group>
                    <Switch
                      id="scene-preview-only"
                      label="Scene Preview Only"
                      checked={scenePreviewOnly}
                      onChange={(event) => setTvConfig("scenePreviewOnly", event.target.checked)}
                    />
                    <Form.Text className="text-muted">
                      Play a short preview rather than the full scene. (Requires the preview files to have been
                      generated in Stash for a scene otherwise the full scene will be shown.)
                    </Form.Text>
                  </Form.Group>
                  {!scenePreviewOnly && (
                    <>
                      <Form.Group>
                        <label htmlFor="start-position">Play From…</label>
                        <Select<(typeof startPositionOptions)[number]>
                          inputId="start-position"
                          value={startPositionOptions.find((option) => option.value === startPosition) ?? null}
                          onChange={(newValue: (typeof startPositionOptions)[number] | null) =>
                            newValue && setTvConfig("startPosition", newValue.value)
                          }
                          options={startPositionOptions}
                        />
                        <Form.Text className="text-muted">The point in the scene to start playback from.</Form.Text>
                      </Form.Group>

                      <Form.Group>
                        <label htmlFor="end-position">End Play After…</label>
                        <Select<(typeof endPositionOptions)[number]>
                          inputId="end-position"
                          value={endPositionOptions.find((option) => option.value === endPosition) ?? null}
                          onChange={(newValue: (typeof endPositionOptions)[number] | null) =>
                            newValue && setTvConfig("endPosition", newValue.value)
                          }
                          options={endPositionOptions}
                        />
                        <Form.Text className="text-muted">The point in the scene to end playback.</Form.Text>

                        {endPosition === "fixed-length" && (
                          <Form.Group>
                            <label htmlFor="play-length">Play Length (Seconds)</label>
                            <Form.Control
                              type="number"
                              id="play-length"
                              className="text-input"
                              value={playLength ?? ""}
                              onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                                setTvConfig("playLength", parseOptionalInt(event))
                              }
                            />
                            <Form.Text className="text-muted">
                              The length to play the scene for after the start point. Will play the full scene if not
                              set.
                            </Form.Text>
                          </Form.Group>
                        )}

                        {endPosition === "random-length" && (
                          <Form.Group>
                            <label>Random Play Length Range (Seconds)</label>
                            <div className="inline">
                              <label htmlFor="min-play-length" className="sr-only">
                                Random Length Minimum
                              </label>
                              <Form.Control
                                type="number"
                                id="min-play-length"
                                className="text-input"
                                placeholder="Min"
                                value={minPlayLength ?? ""}
                                onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                                  setTvConfig("minPlayLength", parseOptionalInt(event))
                                }
                              />
                              <label htmlFor="max-play-length" className="sr-only">
                                Random Length Maximum
                              </label>
                              <Form.Control
                                type="number"
                                id="max-play-length"
                                className="text-input"
                                value={maxPlayLength ?? ""}
                                placeholder="Max"
                                onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                                  setTvConfig("maxPlayLength", parseOptionalInt(event))
                                }
                              />
                            </div>
                            <Form.Text className="text-muted">
                              Sets the minimum and maximum length to randomly play the scene for.
                            </Form.Text>
                          </Form.Group>
                        )}
                      </Form.Group>
                    </>
                  )}
                </Tab.Pane>
                <Tab.Pane eventKey="marker">
                  <Form.Group>
                    <Switch
                      id="marker-preview-only"
                      label="Play Low-res Preview"
                      checked={markerPreviewOnly}
                      onChange={(event) => setTvConfig("markerPreviewOnly", event.target.checked)}
                    />
                    <Form.Text className="text-muted">
                      Play the low-resolution marker preview which can be useful for low bandwidth situations. (Requires
                      the preview files to have been generated in Stash for a marker otherwise the full-quality video
                      will be shown.)
                    </Form.Text>
                  </Form.Group>
                </Tab.Pane>
              </Tab.Content>
            </Card.Body>
          </Card>
        </div>
      </Tab.Container>

      <Form.Group>
        <Switch
          id="crt-effect"
          label="CRT Effect"
          checked={crtEffect}
          onChange={(event) => setTvConfig("crtEffect", event.target.checked)}
        />
        <Form.Text className="text-muted">Emulate the visual effects of an old CRT television.</Form.Text>
        {crtEffect && (
          <Form.Group>
            <Slider
              id="crt-effect-strength"
              min={0}
              max={1}
              step={0.2}
              marks
              value={[crtEffectStrength]}
              onValueChange={(e) => setTvConfig("crtEffectStrength", Number(e[0]))}
            />
            <Form.Text className="text-muted">Adjusts how strong the CRT effect is.</Form.Text>
          </Form.Group>
        )}
      </Form.Group>
    </>
  );
}
