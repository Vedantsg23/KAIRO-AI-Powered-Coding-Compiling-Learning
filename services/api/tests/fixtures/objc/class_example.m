#import <Foundation/Foundation.h>

@interface Counter : NSObject {
    NSInteger count;
}
@property (nonatomic) NSInteger count;
- (void)increment;
@end

@implementation Counter
@synthesize count;
- (void)increment { self.count += 1; }
@end

int main(void) {
    @autoreleasepool {
        Counter *c = [[Counter alloc] init];
        [c increment];
        [c increment];
        NSDictionary *ages = @{@"Asha": @21};
        NSArray *names = @[@"Asha", @"Ravi"];
        printf("count = %ld, %s is %d, %lu names\n", (long)c.count, [[names objectAtIndex:0] UTF8String],
               [[ages objectForKey:@"Asha"] intValue], (unsigned long)[names count]);
        @try {
            [names objectAtIndex:9];
        } @catch (NSException *e) {
            printf("caught %s\n", [[e name] UTF8String]);
        }
        [c release];
    }
    return 0;
}
