import test from 'node:test'
import assert from 'node:assert/strict'
import { formatReportMetricValue, reportMetricBarWidth } from '../src/reportMetricFormatting.js'

test('report metrics render non-numeric placeholders without NaN', () => {
  assert.equal(formatReportMetricValue('—'), '—')
  assert.equal(formatReportMetricValue(Number.NaN), '—')
  assert.equal(formatReportMetricValue(null), '—')
  assert.equal(formatReportMetricValue('  '), '—')
})

test('report metrics format finite numbers and numeric strings', () => {
  assert.equal(formatReportMetricValue(0), '0')
  assert.equal(formatReportMetricValue(1200), '1,200')
  assert.equal(formatReportMetricValue('17'), '17')
})

test('report bars return zero for placeholders and invalid ranges', () => {
  assert.equal(reportMetricBarWidth('—', 10), 0)
  assert.equal(reportMetricBarWidth(Number.NaN, 10), 0)
  assert.equal(reportMetricBarWidth(10, 0), 0)
  assert.equal(reportMetricBarWidth(0, 10), 0)
})

test('report bars keep a visible minimum and clamp at 100 percent', () => {
  assert.equal(reportMetricBarWidth(1, 100), 5)
  assert.equal(reportMetricBarWidth(5, 10), 50)
  assert.equal(reportMetricBarWidth(20, 10), 100)
})
