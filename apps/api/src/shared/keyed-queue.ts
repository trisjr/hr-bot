/**
 * Chạy task tuần tự theo khóa: cùng khóa thì lần lượt, khác khóa thì song song.
 * Task lỗi không chặn task sau cùng khóa.
 */
export class KeyedQueue {
  private readonly tails = new Map<string, Promise<unknown>>();

  run<T>(key: string, task: () => Promise<T>): Promise<T> {
    const prev = this.tails.get(key) ?? Promise.resolve();
    const result = prev.then(task, task);
    const tail = result.then(
      () => undefined,
      () => undefined,
    );
    this.tails.set(key, tail);
    void tail.then(() => {
      if (this.tails.get(key) === tail) this.tails.delete(key);
    });
    return result;
  }

  /** Số khóa đang có task chờ hoặc đang chạy. */
  get activeKeys(): number {
    return this.tails.size;
  }
}
