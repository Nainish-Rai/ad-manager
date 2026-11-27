'use client'

import Form from 'next/form'

import type { RadarFilters as Filters, RegulatorySource } from '@/server/services/radar'
import { Button } from '@/ui/button'

import { SOURCE_LABELS } from './copy'

const SELECT_CLASS = 'bg-background text-foreground h-9 rounded-lg border px-2 text-sm'

/** Filters live in the URL, so a filtered Radar can be shared and survives a refresh. */
export function RadarFilters({ filters, hasWatches }: { filters: Filters; hasWatches: boolean }) {
  return (
    <Form
      action="/radar"
      className="flex flex-wrap items-end gap-3"
      onChange={(event) => event.currentTarget.requestSubmit()}
    >
      <label className="flex flex-col gap-1 text-sm">
        Source
        <select name="source" className={SELECT_CLASS} defaultValue={filters.source}>
          <option value="all">All sources</option>
          {(Object.keys(SOURCE_LABELS) as RegulatorySource[]).map((source) => (
            <option key={source} value={source}>
              {SOURCE_LABELS[source]}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Ads
        <select name="affects" className={SELECT_CLASS} defaultValue={filters.affects}>
          <option value="all">All updates</option>
          <option value="mine">Affects my Ads</option>
        </select>
      </label>
      {hasWatches ? (
        <label className="flex flex-col gap-1 text-sm">
          Watches
          <select name="watched" className={SELECT_CLASS} defaultValue={filters.watched}>
            <option value="all">Everything</option>
            <option value="watched">My watched products</option>
          </select>
        </label>
      ) : null}
      <noscript>
        <Button type="submit" variant="outline">
          Apply
        </Button>
      </noscript>
    </Form>
  )
}
