;; Welcome to Clojure! Press Run (Ctrl+Enter) to run this program.
(def marks [72 88 95 64 81])

(def total (reduce + marks))
(def average (double (/ total (count marks))))

(println "Total:" total)
(println "Average:" average)
(println "Passed:" (filter #(>= % 70) marks))
