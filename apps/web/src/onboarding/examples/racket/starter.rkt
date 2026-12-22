#lang racket
;; Welcome to Racket! Press Run (Ctrl+Enter) to run this program.
(define marks '(72 88 95 64 81))

(define total (apply + marks))
(define average (exact->inexact (/ total (length marks))))

(printf "Total: ~a\n" total)
(printf "Average: ~a\n" average)
(printf "Passed: ~a\n" (filter (lambda (m) (>= m 70)) marks))
