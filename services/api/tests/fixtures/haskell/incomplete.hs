describe :: Int -> String
describe 1 = "one"
describe 2 = "two"

main :: IO ()
main = do
  putStrLn (describe 1)
  putStrLn (describe 3)
