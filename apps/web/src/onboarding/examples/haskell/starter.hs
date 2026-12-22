-- Welcome to Haskell (GHC)! Press Run (Ctrl+Enter) to compile and run this program.
marks :: [Int]
marks = [72, 88, 95, 64, 81]

average :: [Int] -> Double
average xs = fromIntegral (sum xs) / fromIntegral (length xs)

main :: IO ()
main = do
  putStrLn ("Total: " ++ show (sum marks))
  putStrLn ("Average: " ++ show (average marks))
  putStrLn ("Passed: " ++ show (filter (>= 70) marks))
