#import <Foundation/Foundation.h>

@interface Counter : NSObject
@property (nonatomic) NSInteger count;
- (void)increment;
@end

@implementation Counter
- (void)increment { self.count += 1; }
@end

int main(void) {
    @autoreleasepool {
        Counter *c = [[Counter alloc] init];
        [c increment];
        [c increment];
        NSDictionary *ages = @{@"Asha": @21};
        printf("count = %ld, Asha is %d\n", (long)c.count, [ages[@"Asha"] intValue]);
        [c release];
    }
    return 0;
}
