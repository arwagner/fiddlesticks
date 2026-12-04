// A binary heap: whatever is pushed comes back out lowest priority first. The solvers' best-first searches
// keep the boards they have still to look at in one.
export class PriorityQueue<Item> {
  private entries: { item: Item; priority: number }[] = []

  get size(): number {
    return this.entries.length
  }

  push(item: Item, priority: number): void {
    const entries = this.entries
    entries.push({ item, priority })
    let child = entries.length - 1

    while (child > 0) {
      const parent = (child - 1) >> 1

      if (entries[parent].priority <= entries[child].priority) {
        break
      }

      ;[entries[parent], entries[child]] = [entries[child], entries[parent]]
      child = parent
    }
  }

  pop(): Item | undefined {
    const entries = this.entries
    const top = entries[0]
    const last = entries.pop()

    if (entries.length > 0 && last) {
      entries[0] = last
      let parent = 0

      for (;;) {
        const left = 2 * parent + 1
        const right = left + 1
        let lowest = parent

        if (left < entries.length && entries[left].priority < entries[lowest].priority) {
          lowest = left
        }

        if (right < entries.length && entries[right].priority < entries[lowest].priority) {
          lowest = right
        }

        if (lowest === parent) {
          break
        }

        ;[entries[parent], entries[lowest]] = [entries[lowest], entries[parent]]
        parent = lowest
      }
    }

    return top?.item
  }
}
