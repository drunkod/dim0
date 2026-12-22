import { test } from "vitest"
import { checkScheduleSupplement } from "./schedule-supplement.cases"

checkScheduleSupplement((name, fn) => test(name, fn))
