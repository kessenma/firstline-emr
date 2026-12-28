"use client";

import { useState } from "react";
import { Button, IconButton } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { X, Plus, Bookmark } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useFilterPresets } from "@/hooks/useFilterPresets";

export function PresetChips() {
  const { presets, activePresetId, savePreset, deletePreset, applyPreset, canSaveMore } =
    useFilterPresets();
  const [saveOpen, setSaveOpen] = useState(false);
  const [presetName, setPresetName] = useState("");
  const [saveError, setSaveError] = useState("");

  const handleSave = () => {
    const result = savePreset(presetName);
    if (result.success) {
      setPresetName("");
      setSaveOpen(false);
      setSaveError("");
    } else {
      setSaveError(result.error || "Failed to save");
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5 px-4 mb-2">
      <Bookmark className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
      {presets.map((preset) => (
        <div key={preset.id} className="flex items-center">
          <Button
            intent={activePresetId === preset.id ? "primary" : "outline"}
            size="sm"
            className="rounded-r-none"
            onClick={() => applyPreset(preset)}
          >
            {preset.name}
          </Button>
          {!preset.isBuiltIn && (
            <IconButton label={`Delete view ${preset.name}`} icon={<X className="h-3 w-3" />}
              intent={activePresetId === preset.id ? "primary" : "outline"}
              size="icon-sm"
              className="rounded-l-none border-l-0"
              onClick={() => deletePreset(preset.id)} />
          )}
          {preset.isBuiltIn && (
            // Invisible spacer to match the rounded corner
            <span className="h-7 w-0" />
          )}
        </div>
      ))}

      {canSaveMore && (
        <Popover open={saveOpen} onOpenChange={setSaveOpen}>
          <PopoverTrigger asChild>
            <Button
              intent="ghost"
              size="sm"
            >
              <Plus className="h-3 w-3" />
              Save view
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-64 p-3" align="start">
            <div className="space-y-2">
              <span className="text-xs font-medium">Save current filters</span>
              <Input
                value={presetName}
                onChange={(e) => {
                  setPresetName(e.target.value);
                  setSaveError("");
                }}
                placeholder="Preset name..."
                className="h-8 text-sm"
                onKeyDown={(e) => e.key === "Enter" && handleSave()}
                autoFocus
              />
              {saveError && (
                <p className="text-xs text-destructive">{saveError}</p>
              )}
              <Button intent="primary" size="sm" className="w-full" onClick={handleSave}>
                Save
              </Button>
            </div>
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}
